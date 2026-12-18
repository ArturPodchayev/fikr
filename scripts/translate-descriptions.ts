/**
 * Перевод описаний банков ru → uz (латиница) через текущий LLM_PROVIDER.
 *   npm run companies:translate            — только где description_uz пусто
 *   npm run companies:translate -- --force — перевести всё заново
 * Спорные переводы попадают в data/description-uz-review.md для вычитки.
 */
import { config } from "dotenv";
import { writeFileSync } from "node:fs";
import { z } from "zod";
config({ path: ".env.local" });

const REVIEW = "data/description-uz-review.md";

const Translation = z.object({
  uz: z.string().min(10),
  uncertain: z.boolean(),
  note: z.string().nullable(),
});

const SYSTEM = `You translate short company descriptions from Russian into Uzbek (Latin script) for fikr.uz.
Rules:
- Modern Uzbek Latin orthography. Use the plain ASCII apostrophe ' in o', g' and for the tutuq belgisi (e.g. "o'tkazma", "ma'lumot"), never ‘ ’ ʻ ʼ or backticks.
- Keep brand names as they are (Hamkorbank, Uzum Bank). Banking terms the way Uzbek banks write them: omonat, kredit, karta, muddatli to'lov, pul o'tkazmalari.
- Same meaning and length, neutral tone, no additions.
- uncertain = true if a term or phrase has no settled Uzbek equivalent or you are not sure; explain briefly in note (in Russian). Otherwise note = null.`;

/** Типографские апострофы → обычный ' (на случай, если модель их всё же вставит). */
export function normalizeApostrophes(text: string): string {
  return text.replace(/[‘’ʻʼ`´]/g, "'").replace(/'{2,}/g, "'");
}

async function main() {
  const force = process.argv.includes("--force");
  const { and, eq, isNotNull, isNull } = await import("drizzle-orm");
  const { getDb, schema } = await import("@/server/db");
  const { getLlm } = await import("@/server/llm");
  const llm = getLlm();
  if (!llm) throw new Error("LLM не настроен (LLM_PROVIDER / ключ)");
  const db = getDb();

  const rows = await db
    .select({ id: schema.companies.id, slug: schema.companies.slug, name: schema.companies.name, ru: schema.companies.descriptionRu })
    .from(schema.companies)
    .innerJoin(schema.categories, eq(schema.categories.id, schema.companies.categoryId))
    .where(
      and(
        eq(schema.categories.slug, "bank"),
        isNotNull(schema.companies.descriptionRu),
        force ? undefined : isNull(schema.companies.descriptionUz),
      ),
    );

  const review: string[] = [];
  let done = 0;
  for (const row of rows) {
    const out = await llm.completeJson(Translation, {
      tier: "writer",
      lang: "uz",
      maxTokens: 800,
      system: SYSTEM,
      user: JSON.stringify({ company: row.name, description_ru: row.ru }),
    });
    if (!out) {
      console.warn(`${row.slug}: перевод не получен, пропуск`);
      review.push(`- **${row.name}** (\`${row.slug}\`): перевод не получен — нужен вручную.`);
      continue;
    }
    const uz = normalizeApostrophes(out.uz.trim());
    await db.update(schema.companies).set({ descriptionUz: uz }).where(eq(schema.companies.id, row.id));
    done++;
    if (out.uncertain) {
      review.push(`- **${row.name}** (\`${row.slug}\`)\n  - ru: ${row.ru}\n  - uz: ${uz}\n  - вопрос: ${out.note ?? "—"}`);
    }
    console.log(`${row.slug}${out.uncertain ? " [на вычитку]" : ""}: ${uz}`);
  }

  writeFileSync(
    REVIEW,
    `# Описания банков на узбекском — на вычитку\n\nПереведено через ${llm.name}: ${done} из ${rows.length}. Ниже — спорные места; исправлять прямо в БД (companies.description_uz) или в кабинете.\n\n${review.join("\n") || "Спорных нет."}\n`,
    "utf8",
  );
  console.log(`переведено ${done}/${rows.length}, на вычитку ${review.length} → ${REVIEW}`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
