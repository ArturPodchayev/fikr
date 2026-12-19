import "server-only";
import { and, desc, eq, gte, isNull, sql, type AnyColumn, type SQL } from "drizzle-orm";
import type { AudienceFilter } from "@/server/ai/audience";
import { getDb, schema } from "@/server/db";
import type { CabinetMember } from "./auth";
import { buildWeeklySeries, weekStarts } from "./weekly";

/**
 * Дашборды кабинета. Данные о своей компании — подробно; о рынке —
 * только агрегаты по отрасли (ни одной чужой жалобы, ни одного чужого имени).
 * Запросы последовательные (историческое; с драйвером pg можно параллелить).
 */

const c = schema.complaints;
const WEEKS = 8;
// Литералом, не параметром: иначе выражение в select и group by получает
// разные $n, и Postgres не считает их одинаковыми.
const TZ = sql.raw("'Asia/Tashkent'");

export interface Kpis {
  total: number;
  resolvedShare: number | null;
  medianFirstResponseHours: number | null;
  medianResolutionHours: number | null;
}

const hours = (from: AnyColumn, to: AnyColumn) =>
  sql`extract(epoch from (${to} - ${from})) / 3600.0`;

/** Условие сегмента клиента: 'all' — без условия, иначе только свой срез. */
function audienceWhere(audience: AudienceFilter): SQL | undefined {
  return audience === "all" ? undefined : eq(c.audience, audience);
}

async function kpis(where: SQL, audience: AudienceFilter = "all"): Promise<Kpis> {
  const [row] = await getDb()
    .select({
      total: sql<number>`count(*)::int`,
      resolved: sql<number>`(count(*) filter (where ${c.status} = 'resolved'))::int`,
      medianFirst: sql<number | null>`(percentile_cont(0.5) within group (order by ${hours(c.createdAt, c.firstResponseAt)}) filter (where ${c.firstResponseAt} is not null))::float8`,
      medianResolution: sql<number | null>`(percentile_cont(0.5) within group (order by ${hours(c.createdAt, c.resolvedAt)}) filter (where ${c.status} = 'resolved' and ${c.resolvedAt} is not null))::float8`,
    })
    .from(c)
    .innerJoin(schema.companies, eq(c.companyId, schema.companies.id))
    .where(and(isNull(c.hiddenAt), eq(c.kind, "case"), audienceWhere(audience), where));
  const total = row?.total ?? 0;
  return {
    total,
    resolvedShare: total ? (row?.resolved ?? 0) / total : null,
    medianFirstResponseHours: row?.medianFirst ?? null,
    medianResolutionHours: row?.medianResolution ?? null,
  };
}

export async function getCabinetAnalytics(
  member: CabinetMember,
  now = new Date(),
  audience: AudienceFilter = "all",
) {
  const db = getDb();
  const weeks = weekStarts(now, WEEKS);
  const since = new Date(`${weeks[0]}T00:00:00+05:00`);
  const own = eq(c.companyId, member.companyId);
  const inAudience = audienceWhere(audience);

  const week = sql<string>`to_char(date_trunc('week', ${c.createdAt} at time zone ${TZ}), 'YYYY-MM-DD')`;
  const weeklyRows = await db
    .select({ week, topic: schema.topics.slug, n: sql<number>`count(*)::int` })
    .from(c)
    .leftJoin(schema.topics, eq(c.topicId, schema.topics.id))
    .where(and(own, isNull(c.hiddenAt), eq(c.kind, "case"), inAudience, gte(c.createdAt, since)))
    .groupBy(week, schema.topics.slug);

  const topicNames = await db
    .select({ slug: schema.topics.slug, nameUz: schema.topics.nameUz, nameRu: schema.topics.nameRu })
    .from(schema.topics);

  const events = await db
    .select({ date: schema.companyEvents.date, label: schema.companyEvents.label })
    .from(schema.companyEvents)
    .where(and(eq(schema.companyEvents.companyId, member.companyId), gte(schema.companyEvents.date, weeks[0])))
    .orderBy(schema.companyEvents.date);

  const [company] = await db
    .select({ categoryId: schema.companies.categoryId })
    .from(schema.companies)
    .where(eq(schema.companies.id, member.companyId));

  const ownKpis = await kpis(own, audience);
  const marketKpis = company
    ? await kpis(eq(schema.companies.categoryId, company.categoryId), audience)
    : null;

  const topTopics = await db
    .select({ topic: schema.topics.slug, n: sql<number>`count(*)::int` })
    .from(c)
    .leftJoin(schema.topics, eq(c.topicId, schema.topics.id))
    .where(and(own, isNull(c.hiddenAt), eq(c.kind, "case"), inAudience, gte(c.createdAt, new Date(now.getTime() - 90 * 24 * 60 * 60_000))))
    .groupBy(schema.topics.slug)
    .orderBy(desc(sql`count(*)`))
    .limit(8);

  const karma = await db
    .select({
      delta: schema.karmaLog.delta,
      reason: schema.karmaLog.reason,
      createdAt: schema.karmaLog.createdAt,
      number: c.number,
    })
    .from(schema.karmaLog)
    .leftJoin(c, eq(schema.karmaLog.complaintId, c.id))
    .where(eq(schema.karmaLog.companyId, member.companyId))
    .orderBy(desc(schema.karmaLog.createdAt))
    .limit(20);

  return {
    weekly: buildWeeklySeries(weeklyRows, weeks),
    topicNames: new Map(topicNames.map((t) => [t.slug, t])),
    events,
    own: ownKpis,
    market: marketKpis,
    topTopics,
    karma,
  };
}
