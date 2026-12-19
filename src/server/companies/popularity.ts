import "server-only";
import { desc, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/server/db";

const TTL_MS = 5 * 60_000;
let cache: { at: number; value: Map<string, number> } | undefined;

/**
 * Сколько отзывов у каждой компании: по этому порядку раздаём подсказки
 * распознавателю (о ком чаще пишут, того он должен писать правильно).
 * Кэш на 5 минут — как у справочника.
 */
export async function companyPopularity(): Promise<Map<string, number>> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.value;
  const rows = await getDb()
    .select({ slug: schema.companies.slug, total: sql<number>`count(${schema.complaints.id})::int` })
    .from(schema.companies)
    .leftJoin(schema.complaints, eq(schema.complaints.companyId, schema.companies.id))
    .groupBy(schema.companies.slug)
    .orderBy(desc(sql`count(${schema.complaints.id})`));
  const value = new Map(rows.map((r) => [r.slug, r.total]));
  cache = { at: Date.now(), value };
  return value;
}
