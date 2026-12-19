import "server-only";
import type { TrustLevel } from "@/server/identity/trust";
import { and, asc, count, desc, eq, gte, isNull, sql, type SQL } from "drizzle-orm";
import { incidentForSignal, type SignalIncident } from "@/server/incidents";
import type { ReplyCheck } from "@/server/ai/reply-check";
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
};

function cardsQuery(where: SQL | undefined) {
  return getDb()
    .select(cardFields)
    .from(c)
    .innerJoin(schema.companies, eq(c.companyId, schema.companies.id))
    .leftJoin(schema.topics, eq(c.topicId, schema.topics.id))
    // Сигналы о сбое живут в инцидентах («у меня тоже»), не в ленте.
    .where(and(isNull(c.hiddenAt), eq(c.kind, "case"), where))
    .orderBy(desc(c.createdAt));
}

/** Лента: страница `page` (с 1). hasNext — есть ли следующая страница. */
export async function listPublicComplaints(opts: {
  page?: number;
  perPage?: number;
  companyId?: string;
}): Promise<{ items: PublicComplaintCard[]; hasNext: boolean }> {
  const perPage = opts.perPage ?? 20;
  const page = Math.max(1, opts.page ?? 1);
  const rows = await cardsQuery(opts.companyId ? eq(c.companyId, opts.companyId) : undefined)
    .limit(perPage + 1)
    .offset((page - 1) * perPage);
  return { items: rows.slice(0, perPage), hasNext: rows.length > perPage };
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

export interface PublicComplaint extends PublicComplaintCard {
  companyCategoryUz: string;
  companyCategoryRu: string;
  /** Когда случилось, YYYY-MM-DD (из карточки бота). */
  incidentDate: string | null;
  /** Чего хочет автор (ответ на уточняющий вопрос бота). */
  ask: string | null;
  /** Насколько подтверждён автор (бейдж у жалобы), без его личных данных. */
  authorTrust: { level: TrustLevel; demo: boolean };
  resolution: { resolved: boolean; rating: number | null; comment: string | null } | null;
  messages: PublicReply[];
  kind: "case" | "signal";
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
      authorTrustDemo: schema.users.trustDemo,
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
    companyName: row.companyName,
    companySlug: row.companySlug,
    topicUz: row.topicUz,
    topicRu: row.topicRu,
    companyCategoryUz: row.companyCategoryUz,
    companyCategoryRu: row.companyCategoryRu,
    incidentDate: row.incidentDate,
    authorTrust: { level: row.authorTrustLevel, demo: row.authorTrustDemo },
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
