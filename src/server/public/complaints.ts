import "server-only";
import type { TrustLevel } from "@/server/identity/trust";
import { and, asc, count, desc, eq, gte, isNull, ne, sql, type SQL } from "drizzle-orm";
import { incidentForSignal, type SignalIncident } from "@/server/incidents";
import type { ComplaintKind } from "@/server/ai/complaint-kind";
import type { ReplyCheck } from "@/server/ai/reply-check";
import { hasFacts, type EvidenceFacts } from "@/server/ai/evidence";
import {
  AMOUNT_FLOOR_UZS,
  AMOUNT_FULL_UZS,
  FRESHNESS_POWER,
  ME_TOO_FULL,
  WEIGHT,
} from "@/server/complaints/weight";
import { getDb, schema } from "@/server/db";

/**
 * Публичное чтение жалоб для сайта. Только то, что можно показать всем:
 * скрытые модерацией жалобы, приватные сообщения, вложения и данные автора сюда не попадают.
 */

const c = schema.complaints;

export type ComplaintStatus = (typeof schema.complaintStatus.enumValues)[number];

export interface PublicComplaintCard {
  number: number;
  title: string | null;
  body: string;
  status: ComplaintStatus;
  createdAt: Date;
  firstResponseAt: Date | null;
  companyName: string;
  companySlug: string;
  topicUz: string | null;
  topicRu: string | null;
  /** Демо-жалоба: на сайте помечается плашкой. */
  isDemo: boolean;
  /** Перенос из открытого источника: название источника и ссылка на исходный пост. */
  source: { name: string; url: string | null } | null;
  /** К отзыву приложен скриншот или чек (сам файл приватный). */
  hasEvidence: boolean;
  /** case — проблема, thanks — благодарность (в ленте помечается отдельно). */
  kind: ComplaintKind;
}

const cardFields = {
  number: c.number,
  title: c.title,
  body: c.body,
  status: c.status,
  createdAt: c.createdAt,
  firstResponseAt: c.firstResponseAt,
  companyName: schema.companies.name,
  companySlug: schema.companies.slug,
  topicUz: schema.topics.nameUz,
  topicRu: schema.topics.nameRu,
  isDemo: c.isDemo,
  sourceName: c.sourceName,
  sourceUrl: c.sourceUrl,
  hasEvidence: sql<boolean>`exists (select 1 from ${schema.complaintAttachments} ev
    where ev.complaint_id = ${c.id} and ev.kind = 'photo')`,
  kind: c.kind,
};

/** Источник для карточки: null — обычный отзыв нашего пользователя. */
export function publicSourceOf(
  row: { sourceName: string | null; sourceUrl: string | null },
): { name: string; url: string | null } | null {
  return row.sourceName ? { name: row.sourceName, url: row.sourceUrl } : null;
}

type CardRow = Omit<PublicComplaintCard, "source"> & { sourceName: string | null; sourceUrl: string | null };

function toCard({ sourceName, sourceUrl, ...rest }: CardRow): PublicComplaintCard {
  return { ...rest, source: publicSourceOf({ sourceName, sourceUrl }) };
}

/**
 * Вес дела в SQL — те же правила, что в caseWeight() (complaints/weight.ts):
 * сумма, чек, дата, «чего хочу», доверие автора, канал, «у меня так же».
 * Константы продублированы через шаблон, чтобы формула жила в одном месте.
 */
const meTooCount = sql<number>`(select count(*)::int from ${schema.meToo} where ${schema.meToo.complaintId} = ${c.id})`;
const hasEvidence = sql`(${c.voiceUrl} is not null or exists (select 1 from ${schema.complaintAttachments} a where a.complaint_id = ${c.id}))`;

const weightSql = sql<number>`(
  ${WEIGHT.amount} * least(1, greatest(0,
    ln(greatest(coalesce(${c.amount}::float8, 0), ${AMOUNT_FLOOR_UZS}) / ${AMOUNT_FLOOR_UZS}) /
    ln(${AMOUNT_FULL_UZS}::float8 / ${AMOUNT_FLOOR_UZS})))
  + ${WEIGHT.meToo} * least(1, ln(1 + ${meTooCount}) / ln(1 + ${ME_TOO_FULL}::float8))
  + case when ${hasEvidence} then ${WEIGHT.evidence} else 0 end
  + case when ${c.incidentDate} is not null then ${WEIGHT.incidentDate} else 0 end
  + case when ${c.ask} is not null then ${WEIGHT.ask} else 0 end
  + case ${schema.users.trustLevel}
      when 'able' then ${WEIGHT.trust.able}
      when 'phone' then ${WEIGHT.trust.phone}
      else 0 end
  + case when ${c.source} = 'web' then 0 else ${WEIGHT.source.bot} end
)`;

/** Порядок «важное»: вес дела, затухающий со временем — та же формула, что feedRank(). */
const rankSql = sql`(${weightSql} + 1) / power(extract(epoch from (now() - ${c.createdAt})) / 3600 + 1, ${FRESHNESS_POWER})`;

function cardsQuery(where: SQL | undefined, sort: FeedSort) {
  return getDb()
    .select(cardFields)
    .from(c)
    .innerJoin(schema.companies, eq(c.companyId, schema.companies.id))
    .innerJoin(schema.users, eq(c.authorId, schema.users.id))
    .leftJoin(schema.topics, eq(c.topicId, schema.topics.id))
    // Сигналы о сбое живут в инцидентах («у меня тоже»), не в ленте.
    .where(and(isNull(c.hiddenAt), ne(c.kind, "signal"), where))
    .orderBy(sort === "weight" ? desc(rankSql) : desc(c.createdAt));
}

/** fresh — хронология (вся лента), weight — по весу дела с затуханием (главная). */
export type FeedSort = "fresh" | "weight";

/** Фильтр ленты: всё / ждут ответа / компания ответила / автор отметил решение. */
export const FEED_FILTERS = ["all", "waiting", "answered", "resolved"] as const;
export type FeedFilter = (typeof FEED_FILTERS)[number];

/** Читает ?filter= из адреса; что угодно постороннее — это «all». */
export function parseFeedFilter(value: string | string[] | undefined): FeedFilter {
  const raw = Array.isArray(value) ? value[0] : value;
  return (FEED_FILTERS as readonly string[]).includes(raw ?? "") ? (raw as FeedFilter) : "all";
}

function filterSql(filter: FeedFilter): SQL | undefined {
  switch (filter) {
    // Ждут ответа: компания ещё не отвечала и дело не закрыто автором.
    case "waiting":
      return and(isNull(c.firstResponseAt), ne(c.status, "resolved"));
    case "answered":
      return sql`${c.firstResponseAt} is not null`;
    case "resolved":
      return eq(c.status, "resolved");
    default:
      return undefined;
  }
}

/** Лента: страница `page` (с 1). hasNext — есть ли следующая страница. */
export async function listPublicComplaints(opts: {
  page?: number;
  perPage?: number;
  companyId?: string;
  sort?: FeedSort;
  filter?: FeedFilter;
}): Promise<{ items: PublicComplaintCard[]; hasNext: boolean }> {
  const perPage = opts.perPage ?? 20;
  const page = Math.max(1, opts.page ?? 1);
  const rows = await cardsQuery(
    and(opts.companyId ? eq(c.companyId, opts.companyId) : undefined, filterSql(opts.filter ?? "all")),
    opts.sort ?? "fresh",
  )
    .limit(perPage + 1)
    .offset((page - 1) * perPage);
  return { items: rows.slice(0, perPage).map(toCard), hasNext: rows.length > perPage };
}

/** Сколько отзывов в каждом состоянии — для подписей на чипах фильтра. */
export async function feedFilterCounts(): Promise<Record<FeedFilter, number>> {
  const [row] = await getDb()
    .select({
      all: count(),
      waiting: sql<number>`count(*) filter (where ${c.firstResponseAt} is null and ${c.status} <> 'resolved')`,
      answered: sql<number>`count(*) filter (where ${c.firstResponseAt} is not null)`,
      resolved: sql<number>`count(*) filter (where ${c.status} = 'resolved')`,
    })
    .from(c)
    .where(and(isNull(c.hiddenAt), ne(c.kind, "signal")));
  return {
    all: Number(row?.all ?? 0),
    waiting: Number(row?.waiting ?? 0),
    answered: Number(row?.answered ?? 0),
    resolved: Number(row?.resolved ?? 0),
  };
}

export interface PublicMessage {
  id: string;
  body: string;
  createdAt: Date;
}

/** Ответ компании: с AI-проверкой и обещанным сроком. */
export interface PublicReply extends PublicMessage {
  check: ReplyCheck | null;
  promisedUntil: string | null;
  promiseKept: boolean | null;
}

/** Факты со скриншота: сумма, дата, компания — показываем строкой под отзывом. */
export async function evidenceFactsFor(complaintId: string): Promise<EvidenceFacts | null> {
  const [row] = await getDb()
    .select({ facts: schema.complaintAttachments.facts })
    .from(schema.complaintAttachments)
    .where(
      and(eq(schema.complaintAttachments.complaintId, complaintId), eq(schema.complaintAttachments.kind, "photo")),
    )
    .limit(1);
  return hasFacts(row?.facts) ? (row!.facts as EvidenceFacts) : null;
}

export interface PublicComplaint extends PublicComplaintCard {
  /** Прочитанные со скриншота факты (если распознали). */
  evidenceFacts: EvidenceFacts | null;
  companyCategoryUz: string;
  companyCategoryRu: string;
  /** Когда случилось, YYYY-MM-DD (из карточки бота). */
  incidentDate: string | null;
  /** Чего хочет автор (ответ на уточняющий вопрос бота). */
  ask: string | null;
  /** Насколько подтверждён автор (бейдж у жалобы), без его личных данных. */
  authorTrust: TrustLevel;
  resolution: { resolved: boolean; rating: number | null; comment: string | null } | null;
  messages: PublicReply[];
  kind: ComplaintKind;
  /** Для сигнала о сбое: инцидент и «у меня тоже». */
  signal: SignalIncident | null;
  /** «Не помогло»: последнее уточнение автора (с маской ПДн), только пока жалоба не решена. */
  clarification: PublicMessage | null;
}

/** Страница жалобы /c/N. null — нет такой или скрыта модерацией. */
export async function getPublicComplaint(number: number): Promise<PublicComplaint | null> {
  if (!Number.isSafeInteger(number) || number <= 0) return null;
  return loadPublicComplaint(number);
}

async function loadPublicComplaint(number: number): Promise<PublicComplaint | null> {
  const db = getDb();
  const [row] = await db
    .select({
      ...cardFields,
      id: c.id,
      kind: c.kind,
      ask: c.ask,
      companyId: c.companyId,
      incidentDate: c.incidentDate,
      authorTrustLevel: schema.users.trustLevel,
      companyCategoryUz: schema.categories.nameUz,
      companyCategoryRu: schema.categories.nameRu,
      resolved: schema.resolutions.resolved,
      rating: schema.resolutions.rating,
      comment: schema.resolutions.comment,
    })
    .from(c)
    .innerJoin(schema.companies, eq(c.companyId, schema.companies.id))
    .innerJoin(schema.categories, eq(schema.companies.categoryId, schema.categories.id))
    .leftJoin(schema.topics, eq(c.topicId, schema.topics.id))
    .leftJoin(schema.resolutions, eq(schema.resolutions.complaintId, c.id))
    .innerJoin(schema.users, eq(c.authorId, schema.users.id))
    .where(and(eq(c.number, number), isNull(c.hiddenAt)));
  if (!row) return null;

  const messages = await db
    .select({
      id: schema.messages.id,
      body: schema.messages.body,
      createdAt: schema.messages.createdAt,
      check: schema.messages.check,
      promisedUntil: schema.messages.promisedUntil,
      promiseKept: schema.messages.promiseKept,
    })
    .from(schema.messages)
    .where(
      and(
        eq(schema.messages.complaintId, row.id),
        eq(schema.messages.visibility, "public"),
        eq(schema.messages.authorType, "company"),
      ),
    )
    .orderBy(asc(schema.messages.createdAt));

  const [clarification] =
    row.status === "not_resolved"
      ? await db
          .select({ id: schema.messages.id, body: schema.messages.body, createdAt: schema.messages.createdAt })
          .from(schema.messages)
          .where(
            and(
              eq(schema.messages.complaintId, row.id),
              eq(schema.messages.visibility, "public"),
              eq(schema.messages.authorType, "user"),
            ),
          )
          .orderBy(desc(schema.messages.createdAt))
          .limit(1)
      : [];

  const { resolved, rating, comment } = row;
  return {
    number: row.number,
    title: row.title,
    body: row.body,
    status: row.status,
    createdAt: row.createdAt,
    firstResponseAt: row.firstResponseAt,
    isDemo: row.isDemo,
    source: publicSourceOf(row),
    hasEvidence: Boolean(row.hasEvidence),
    evidenceFacts: await evidenceFactsFor(row.id),
    companyName: row.companyName,
    companySlug: row.companySlug,
    topicUz: row.topicUz,
    topicRu: row.topicRu,
    companyCategoryUz: row.companyCategoryUz,
    companyCategoryRu: row.companyCategoryRu,
    incidentDate: row.incidentDate,
    authorTrust: row.authorTrustLevel,
    resolution: resolved === null ? null : { resolved, rating, comment },
    messages,
    kind: row.kind,
    ask: row.ask,
    signal: row.kind === "signal" ? await incidentForSignal(row.companyId, row.createdAt) : null,
    clarification: clarification ?? null,
  };
}

/** «Сегодня решено N»: жалобы, которые автор отметил решёнными с начала дня по Ташкенту. */
export async function countResolvedToday(): Promise<number> {
  const startOfDay = sql`date_trunc('day', now() at time zone 'Asia/Tashkent') at time zone 'Asia/Tashkent'`;
  const [row] = await getDb()
    .select({ n: count() })
    .from(schema.resolutions)
    .innerJoin(c, eq(schema.resolutions.complaintId, c.id))
    .where(
      and(
        eq(schema.resolutions.resolved, true),
        isNull(c.hiddenAt),
        gte(schema.resolutions.updatedAt, startOfDay),
      ),
    );
  return row?.n ?? 0;
}

export interface TopicTrend {
  topicUz: string;
  topicRu: string;
  count: number;
}

/** Самые частые темы жалоб за последние `days` дней. */
export async function topicTrends(days = 7, limit = 5): Promise<TopicTrend[]> {
  const since = new Date(Date.now() - days * 24 * 60 * 60_000);
  const n = count();
  return getDb()
    .select({ topicUz: schema.topics.nameUz, topicRu: schema.topics.nameRu, count: n })
    .from(c)
    .innerJoin(schema.topics, eq(c.topicId, schema.topics.id))
    .where(and(isNull(c.hiddenAt), gte(c.createdAt, since)))
    .groupBy(schema.topics.id)
    .orderBy(desc(n))
    .limit(limit);
}
