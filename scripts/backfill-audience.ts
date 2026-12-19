/**
 * Размечает сегмент клиента (физлицо / юрлицо) у отзывов, где он ещё не стоит.
 *   npm run audience:backfill            — разметить всё, что без сегмента
 *   npm run audience:backfill -- --dry   — только посчитать, ничего не писать
 *   npm run audience:backfill -- --all   — перебрать заново даже размеченные
 *
 * Идёт батчами: один запрос к LLM на батч, при сбое — разметка по словам.
 * Берёт и живые отзывы, и переносы из открытых источников, и демо.
 */
import { config } from "dotenv";

config({ path: ".env.local" });

const BATCH = 20;

async function main() {
  const args = process.argv.slice(2);
  const dry = args.includes("--dry");
  const all = args.includes("--all");

  const { isNull, sql } = await import("drizzle-orm");
  const { getDb, schema } = await import("../src/server/db/index");
  const { classifyAudienceBatch } = await import("../src/server/ai/audience");
  type Audience = "retail" | "business";

  const db = getDb();
  const c = schema.complaints;
  const rows = await db
    .select({ id: c.id, number: c.number, body: c.body, transcript: c.transcript, title: c.title })
    .from(c)
    .where(all ? undefined : isNull(c.audience))
    .orderBy(c.number);

  console.log(`Отзывов к разметке: ${rows.length}${dry ? " (--dry, ничего не пишем)" : ""}`);
  if (!rows.length) return;

  const counts: Record<Audience, number> = { retail: 0, business: 0 };
  const businessNumbers: number[] = [];

  for (let i = 0; i < rows.length; i += BATCH) {
    const batch = rows.slice(i, i + BATCH);
    const texts = batch.map((r) => [r.title, r.body, r.transcript].filter(Boolean).join(". "));
    const verdicts = await classifyAudienceBatch(texts);
    for (const [j, row] of batch.entries()) {
      const audience = verdicts[j] ?? "retail";
      counts[audience]++;
      if (audience === "business") businessNumbers.push(row.number);
      if (!dry) await db.update(c).set({ audience }).where(sql`${c.id} = ${row.id}`);
    }
    console.log(`  ${Math.min(i + BATCH, rows.length)} / ${rows.length}`);
  }

  const total = counts.retail + counts.business;
  const pct = (n: number) => `${((n / total) * 100).toFixed(1)}%`;
  console.log("\nРаспределение:");
  console.log(`  физлица (retail):   ${counts.retail} (${pct(counts.retail)})`);
  console.log(`  юрлица (business):  ${counts.business} (${pct(counts.business)})`);
  if (businessNumbers.length) console.log(`  юрлица — номера: ${businessNumbers.join(", ")}`);

  // Что лежит в базе после прогона — по источникам.
  const after = await db.execute(sql`
    select
      coalesce(${c.audience}, 'не размечено') as audience,
      (case when ${c.sourceName} is not null then 'открытые источники'
            when ${c.isDemo} then 'демо'
            else 'живые' end) as origin,
      count(*)::int as n
    from ${c}
    group by 1, 2
    order by 2, 1
  `);
  console.log("\nВ базе сейчас:");
  for (const r of after.rows as { audience: string; origin: string; n: number }[]) {
    console.log(`  ${r.origin.padEnd(20)} ${r.audience.padEnd(14)} ${r.n}`);
  }
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
