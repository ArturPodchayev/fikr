import "server-only";
import { and, count, desc, eq, inArray, isNull, or, type SQL } from "drizzle-orm";
import type { AudienceFilter } from "@/server/ai/audience";
import { getDb, schema } from "@/server/db";
import { splitQueue } from "./priority";

/**
 * Очередь жалоб кабинета. Все запросы ограничены companyId сотрудника:
 * чужие жалобы сюда попасть не могут.
 */

const c = schema.complaints;

export const STATUSES = schema.complaintStatus.enumValues;
export const URGENCIES = schema.urgency.enumValues;
export type ComplaintStatus = (typeof STATUSES)[number];
export type Urgency = (typeof URGENCIES)[number];

export interface QueueFilters {
  status?: ComplaintStatus;
  urgency?: Urgency;
  /** topics.slug */
  topic?: string;
  /** Сегмент клиента: 'all' — вся очередь, иначе только физлица или юрлица. */
  audience?: AudienceFilter;
  page: number;
}

export interface QueueItem {
  id: string;
  number: number;
  audience: "retail" | "business" | null;
  title: string | null;
  excerpt: string;
  status: ComplaintStatus;
  urgency: Urgency;
  riskFlags: schema.RiskFlags;
  amount: string | null;
  createdAt: Date;
  firstResponseAt: Date | null;
  topicUz: string | null;
  topicRu: string | null;
}

const PER_PAGE = 30;
/** Верхние блоки строятся по открытым жалобам; больше этого компания всё равно не разберёт за раз. */
const OPEN_LIMIT = 500;
const EXCERPT = 180;

function excerpt(body: string): string {
  const flat = body.replace(/\s+/g, " ").trim();
  return flat.length > EXCERPT ? `${flat.slice(0, EXCERPT - 1)}…` : flat;
}

function select(where: SQL | undefined) {
  return getDb()
    .select({
      id: c.id,
      number: c.number,
      title: c.title,
      body: c.body,
      status: c.status,
      urgency: c.urgency,
      audience: c.audience,
      riskFlags: c.riskFlags,
      amount: c.amount,
      createdAt: c.createdAt,
      firstResponseAt: c.firstResponseAt,
      topicUz: schema.topics.nameUz,
      topicRu: schema.topics.nameRu,
    })
    .from(c)
    .leftJoin(schema.topics, eq(c.topicId, schema.topics.id))
    .where(where);
}

function toItem({ body, ...row }: Awaited<ReturnType<typeof select>>[number]): QueueItem {
  return { ...row, excerpt: excerpt(body) };
}

/**
 * Скрытые модерацией жалобы и сигналы о сбое (они в инцидентах) в очередь не
 * попадают. Сегмент — часть области видимости: срез «юрлица» не должен
 * показывать розничные дела ни в очереди, ни в горящих блоках сверху.
 */
function companyScope(companyId: string, audience: AudienceFilter = "all"): SQL {
  return and(
    eq(c.companyId, companyId),
    isNull(c.hiddenAt),
    eq(c.kind, "case"),
    audience === "all" ? undefined : eq(c.audience, audience),
  )!;
}

export async function getQueue(companyId: string, filters: QueueFilters) {
  const scope = companyScope(companyId, filters.audience ?? "all");
  const filterWhere = and(
    scope,
    filters.status ? eq(c.status, filters.status) : undefined,
    filters.urgency ? eq(c.urgency, filters.urgency) : undefined,
    filters.topic ? eq(schema.topics.slug, filters.topic) : undefined,
  );

  // Последовательно (историческое; с драйвером pg можно параллелить).
  const open = await select(and(scope, inArray(c.status, ["new", "in_progress", "not_resolved"])))
    .orderBy(c.createdAt)
    .limit(OPEN_LIMIT);
  const page = await select(filterWhere)
    .orderBy(desc(c.createdAt))
    .limit(PER_PAGE + 1)
    .offset((filters.page - 1) * PER_PAGE);
  const [total] = await getDb()
    .select({ n: count() })
    .from(c)
    .leftJoin(schema.topics, eq(c.topicId, schema.topics.id))
    .where(filterWhere);

  const { burning, highRisk } = splitQueue(open.map(toItem));
  return {
    burning,
    highRisk,
    items: page.slice(0, PER_PAGE).map(toItem),
    hasNext: page.length > PER_PAGE,
    total: total?.n ?? 0,
  };
}

/** Темы для фильтра: темы отрасли компании + общие. */
export async function topicsForCompany(companyId: string) {
  const db = getDb();
  const [company] = await db
    .select({ categoryId: schema.companies.categoryId })
    .from(schema.companies)
    .where(eq(schema.companies.id, companyId));
  return db
    .select({ slug: schema.topics.slug, nameUz: schema.topics.nameUz, nameRu: schema.topics.nameRu })
    .from(schema.topics)
    .where(
      company
        ? or(isNull(schema.topics.categoryId), eq(schema.topics.categoryId, company.categoryId))
        : isNull(schema.topics.categoryId),
    )
    .orderBy(schema.topics.id);
}
