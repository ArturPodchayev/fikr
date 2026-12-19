/**
 * Заливает в справочник (`company_aliases`) варианты произношения компаний:
 * как их говорят и как пишет распознаватель («Хамкор», «ТиБиСи», «Нацбанк»).
 *
 * Только сильные (однозначные) варианты: обычные слова вроде «Капитал» или
 * «Турон» в справочник не идут — они живут в пост-обработке транскрипта и
 * засчитываются лишь рядом со словом «банк».
 *
 *   npm run companies:aliases -- --dry   # показать, что добавится
 *   npm run companies:aliases            # записать
 *
 * Идемпотентно: повторный запуск ничего не дублирует.
 */
import { config } from "dotenv";

config({ path: ".env.local" });

async function main() {
  const dry = process.argv.includes("--dry");
  const { asc, eq } = await import("drizzle-orm");
  const { getDb, schema } = await import("../src/server/db");
  const { spokenAliasesFor } = await import("../src/server/companies/spoken");
  const db = getDb();

  const companies = await db
    .select({
      id: schema.companies.id,
      slug: schema.companies.slug,
      name: schema.companies.name,
      category: schema.categories.slug,
    })
    .from(schema.companies)
    .innerJoin(schema.categories, eq(schema.companies.categoryId, schema.categories.id))
    .orderBy(asc(schema.companies.name));

  const existing = await db
    .select({ companyId: schema.companyAliases.companyId, alias: schema.companyAliases.alias })
    .from(schema.companyAliases);
  const have = new Set(existing.map((a) => `${a.companyId}:${a.alias.trim().toLowerCase()}`));

  const rows: { companyId: string; alias: string }[] = [];
  for (const company of companies) {
    const { strong, weak } = spokenAliasesFor(company);
    const fresh = strong.filter((alias) => !have.has(`${company.id}:${alias.trim().toLowerCase()}`));
    if (fresh.length) {
      console.log(`${company.slug}: + ${fresh.join(", ")}`);
      rows.push(...fresh.map((alias) => ({ companyId: company.id, alias: alias.trim() })));
    }
    if (weak.length) console.log(`${company.slug}: только для голоса — ${weak.join(", ")}`);
  }

  if (!rows.length) {
    console.log(`нечего добавлять: ${companies.length} компаний уже со всеми вариантами`);
    process.exit(0);
  }
  if (dry) {
    console.log(`\n--dry: добавилось бы ${rows.length} алиасов у ${companies.length} компаний`);
    process.exit(0);
  }

  const added = await db
    .insert(schema.companyAliases)
    .values(rows)
    .onConflictDoNothing()
    .returning({ id: schema.companyAliases.id });
  console.log(`\nдобавлено ${added.length} алиасов (из ${rows.length} кандидатов)`);
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
