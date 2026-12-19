import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { rankCompanies } from "@/server/ratings/score";

/** Агрегаты по компаниям для рейтингов и страницы компании (только публичные жалобы). */

const c = schema.complaints;
const r = schema.resolutions;

export interface CompanyStats {
  id: string;
  slug: string;
  name: string;
  karma: number;
  legalName: string | null;
  website: string | null;
  logoUrl: string | null;
  descriptionUz: string | null;
  descriptionRu: string | null;
  flags: string[];
  categoryId: number;
  categorySlug: string;
  categoryUz: string;
  categoryRu: string;
  complaints: number;
  resolved: number;
  unanswered: number;
  /** Медиана часов до первого ответа среди отвеченных жалоб. */
  medianResponseHours: number | null;
  /** То же, но неотвеченные жалобы идут со временем ожидания «на сейчас» — для рейтинга. */
  medianWaitHours: number | null;
  avgRating: number | null;
  /** Публичные ответы с AI-проверкой и из них «по делу». */
  checkedReplies: number;
  substantiveReplies: number;
  /** Обещания, по которым автор ответил «Выполнили?». */
  promisesKept: number;
  promisesBroken: number;
}

const m = schema.messages;
/** Ответы компании на её конкретные жалобы (не сигналы, не скрытые). */
const replyCount = (filter: ReturnType<typeof sql>) => sql<number>`(
  select count(*)::int from ${m}
  join ${schema.complaints} cc on cc.id = ${m.complaintId}
  where cc.company_id = ${schema.companies.id} and cc.hidden_at is null and cc.kind = 'case'
    and ${m.authorType} = 'company' and ${m.visibility} = 'public' and ${filter}
)`;

const hours = (from: unknown, to: unknown) =>
  sql`extract(epoch from (${to} - ${from})) / 3600`;

async function statsRows(slug?: string, category?: string): Promise<CompanyStats[]> {
  return getDb()
    .select({
      id: schema.companies.id,
      slug: schema.companies.slug,
      name: schema.companies.name,
      karma: schema.companies.karma,
      legalName: schema.companies.legalName,
      website: schema.companies.website,
      logoUrl: schema.companies.logoUrl,
      descriptionUz: schema.companies.descriptionUz,
      descriptionRu: schema.companies.descriptionRu,
      flags: schema.companies.flags,
      categoryId: schema.categories.id,
      categorySlug: schema.categories.slug,
      categoryUz: schema.categories.nameUz,
      categoryRu: schema.categories.nameRu,
      complaints: sql<number>`count(${c.id})::int`,
      resolved: sql<number>`(count(*) filter (where ${r.resolved}))::int`,
      unanswered: sql<number>`(count(${c.id}) filter (where ${c.firstResponseAt} is null))::int`,
      medianResponseHours: sql<number | null>`(percentile_cont(0.5) within group (order by ${hours(c.createdAt, c.firstResponseAt)}))::float8`,
      medianWaitHours: sql<number | null>`(percentile_cont(0.5) within group (order by ${hours(c.createdAt, sql`coalesce(${c.firstResponseAt}, now())`)}))::float8`,
      avgRating: sql<number | null>`(avg(${r.rating}))::float8`,
      checkedReplies: replyCount(sql`${m.check} is not null`),
      substantiveReplies: replyCount(sql`${m.check}->>'verdict' = 'substantive'`),
      promisesKept: replyCount(sql`${m.promiseKept} = true`),
      promisesBroken: replyCount(sql`${m.promiseKept} = false`),
    })
    .from(schema.companies)
    .innerJoin(schema.categories, eq(schema.companies.categoryId, schema.categories.id))
    // Переносы из открытых источников (source_name) в рейтинг не идут:
    // компания их через нас не получала, отвечать ей было некуда.
    .leftJoin(
      c,
      and(eq(c.companyId, schema.companies.id), isNull(c.hiddenAt), isNull(c.sourceName), eq(c.kind, "case")),
    )
    .leftJoin(r, eq(r.complaintId, c.id))
    .where(
      and(
        slug ? eq(schema.companies.slug, slug) : undefined,
        category ? eq(schema.categories.slug, category) : undefined,
      ),
    )
    .groupBy(schema.companies.id, schema.categories.id);
}

export async function getCompanyStats(slug: string): Promise<CompanyStats | null> {
  const [row] = await statsRows(slug);
  return row ?? null;
}

export interface Ratings {
  /** «Кто решает лучше» — по score (байесовское сглаживание). */
  best: (CompanyStats & { score: number })[];
  /** «Кто молчит» — больше всего жалоб без ответа, при равенстве — дольше ждут. */
  silent: CompanyStats[];
}

export interface RatingFilter {
  /** Только отрасль: "bank". Рынок для сглаживания — тоже по отрасли. */
  category?: string;
  /** Только компании с бейджем (state / digital / foreign …). */
  flag?: string;
}

export async function getRatings(limit = 5, filter: RatingFilter = {}): Promise<Ratings> {
  const rows = await statsRows(undefined, filter.category);
  // Сглаживание считаем по всей отрасли, бейдж лишь сужает список.
  const matches = (s: CompanyStats) => !filter.flag || s.flags.includes(filter.flag);
  const ranked = rankCompanies(rows).filter(matches);
  const silent = rows
    .filter((s) => s.unanswered > 0 && matches(s))
    .sort(
      (a, b) =>
        b.unanswered - a.unanswered || (b.medianWaitHours ?? 0) - (a.medianWaitHours ?? 0),
    );
  return { best: ranked.slice(0, limit), silent: silent.slice(0, limit) };
}

export interface DirectoryEntry {
  slug: string;
  name: string;
  logoUrl: string | null;
  flags: string[];
  complaints: number;
}

/** Все компании отрасли (с бейджем) — каталог под рейтингами, по алфавиту. */
export async function listCompanies(filter: RatingFilter = {}): Promise<DirectoryEntry[]> {
  const rows = await statsRows(undefined, filter.category);
  return rows
    .filter((s) => !filter.flag || s.flags.includes(filter.flag))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(({ slug, name, logoUrl, flags, complaints }) => ({ slug, name, logoUrl, flags, complaints }));
}
