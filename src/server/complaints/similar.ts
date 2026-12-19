import "server-only";
import { and, desc, eq, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { getDb, schema } from "@/server/db";

/**
 * «У других было так же»: похожие жалобы (та же компания и тема) — сколько,
 * сколько решено, за сколько и что помогло (ответы «по делу» на решённых).
 * Демо-жалобы не считаем: цифры должны быть честными.
 */

export const SIMILAR_MIN = 3;

export interface SimilarStats {
  companyName: string;
  topicUz: string;
  topicRu: string;
  total: number;
  resolved: number;
  /** Среднее время до «решено» (мс) среди решённых; null — решённых нет. */
  avgResolveMs: number | null;
  /** Короткие пересказы ответов «по делу», после которых клиент нажал «решено». */
  helped: string[];
}

export function worthShowing(s: Pick<SimilarStats, "total"> | null): boolean {
  return Boolean(s && s.total >= SIMILAR_MIN);
}

export async function similarStats(complaintId: string): Promise<SimilarStats | null> {
  const db = getDb();
  const c = schema.complaints;
  const [self] = await db
    .select({
      companyId: c.companyId,
      topicId: c.topicId,
      lang: c.lang,
      companyName: schema.companies.name,
      topicSlug: schema.topics.slug,
      topicUz: schema.topics.nameUz,
      topicRu: schema.topics.nameRu,
    })
    .from(c)
    .innerJoin(schema.companies, eq(c.companyId, schema.companies.id))
    .leftJoin(schema.topics, eq(c.topicId, schema.topics.id))
    .where(eq(c.id, complaintId));
  // Тема «другое» — не повод говорить «так же».
  if (!self?.topicId || !self.topicSlug || self.topicSlug === "other") return null;

  const similar = and(
    eq(c.companyId, self.companyId),
    eq(c.topicId, self.topicId),
    ne(c.id, complaintId),
    eq(c.kind, "case"),
    eq(c.isDemo, false),
    isNull(c.sourceName),
    isNull(c.hiddenAt),
  );
  const [agg] = await db
    .select({
      total: sql<number>`count(*)::int`,
      resolved: sql<number>`(count(*) filter (where ${c.status} = 'resolved'))::int`,
      avgResolveMs: sql<number | null>`(avg(extract(epoch from (${c.resolvedAt} - ${c.createdAt}))) filter (where ${c.status} = 'resolved' and ${c.resolvedAt} is not null) * 1000)::float8`,
    })
    .from(c)
    .where(similar);
  if (!agg || agg.total < SIMILAR_MIN) return { ...self, topicUz: self.topicUz!, topicRu: self.topicRu!, total: agg?.total ?? 0, resolved: 0, avgResolveMs: null, helped: [] };

  const m = schema.messages;
  const helpedRows = await db
    .select({ summary: sql<string>`${m.check}->>'plainSummary'` })
    .from(m)
    .innerJoin(c, eq(m.complaintId, c.id))
    .where(
      and(
        similar,
        eq(c.status, "resolved"),
        self.lang ? eq(c.lang, self.lang) : undefined,
        eq(m.authorType, "company"),
        eq(m.visibility, "public"),
        isNotNull(m.check),
        sql`${m.check}->>'verdict' = 'substantive'`,
      ),
    )
    .orderBy(desc(m.createdAt))
    .limit(2);

  return {
    companyName: self.companyName,
    topicUz: self.topicUz!,
    topicRu: self.topicRu!,
    total: agg.total,
    resolved: agg.resolved,
    avgResolveMs: agg.avgResolveMs,
    helped: helpedRows.map((r) => r.summary?.trim()).filter((s): s is string => Boolean(s)).map((s) => (s.length > 200 ? `${s.slice(0, 200)}…` : s)),
  };
}
