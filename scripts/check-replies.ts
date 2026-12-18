/**
 * AI-проверка задним числом: метки «по делу / отписка» и обещанные сроки
 * для публичных ответов компаний, у которых проверки ещё нет. Идемпотентно.
 *   npm run replies:check            — все без проверки
 *   npm run replies:check -- --dry   — только показать
 * TBC Bank не трогаем (договорённость с пилотом): --skip=tbc-bank по умолчанию.
 */
import { config } from "dotenv";
config({ path: ".env.local" });

async function main() {
  const dry = process.argv.includes("--dry");
  const skipArg = process.argv.find((a) => a.startsWith("--skip="));
  const skip = (skipArg ? skipArg.slice("--skip=".length) : "tbc-bank").split(",").filter(Boolean);
  const { and, asc, eq, isNull, notInArray } = await import("drizzle-orm");
  const { getDb, schema } = await import("@/server/db");
  const { checkReply } = await import("@/server/ai/reply-check");
  const { getLlm } = await import("@/server/llm");
  if (!getLlm()) throw new Error("LLM не настроен — проверять нечем");

  const m = schema.messages;
  const c = schema.complaints;
  const db = getDb();
  const rows = await db
    .select({ id: m.id, body: m.body, createdAt: m.createdAt, number: c.number, complaint: c.body, lang: c.lang })
    .from(m)
    .innerJoin(c, eq(m.complaintId, c.id))
    .innerJoin(schema.companies, eq(c.companyId, schema.companies.id))
    .where(
      and(
        eq(m.authorType, "company"),
        eq(m.visibility, "public"),
        isNull(m.check),
        skip.length ? notInArray(schema.companies.slug, skip) : undefined,
      ),
    )
    .orderBy(asc(m.createdAt));
  console.log(`ответов без проверки: ${rows.length}`);

  let done = 0;
  for (const row of rows) {
    // Срок «через 3 дня» считаем от даты ответа, а не от сегодня.
    const check = await checkReply({
      complaintText: row.complaint,
      replyText: row.body,
      lang: row.lang === "ru" ? "ru" : "uz",
      now: row.createdAt,
    });
    if (!check) {
      console.log(`#${row.number}: LLM не ответил, пропускаю`);
      continue;
    }
    check.checkedAt = new Date().toISOString();
    console.log(`#${row.number}: ${check.verdict}${check.promisedUntil ? `, обещано до ${check.promisedUntil}` : ""}`);
    if (!dry) {
      await db.update(m).set({ check, promisedUntil: check.promisedUntil }).where(eq(m.id, row.id));
      done++;
    }
  }
  console.log(dry ? "dry run, ничего не записано" : `записано: ${done}`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
