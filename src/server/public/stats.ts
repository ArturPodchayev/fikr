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
}

const hours = (from: unknown, to: unknown) =>
  sql`extract(epoch from (${to} - ${from})) / 3600`;

async function statsRows(slug?: string): Promise<CompanyStats[]> {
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
      categoryUz: schema.categories.nameUz,
      categoryRu: schema.categories.nameRu,
      complaints: sql<number>`count(${c.id})::int`,
      resolved: sql<number>`(count(*) filter (where ${r.resolved}))::int`,
      unanswered: sql<number>`(count(${c.id}) filter (where ${c.firstResponseAt} is null))::int`,
      medianResponseHours: sql<number | null>`(percentile_cont(0.5) within group (order by ${hours(c.createdAt, c.firstResponseAt)}))::float8`,
      medianWaitHours: sql<number | null>`(percentile_cont(0.5) within group (order by ${hours(c.createdAt, sql`coalesce(${c.firstResponseAt}, now())`)}))::float8`,
      avgRating: sql<number | null>`(avg(${r.rating}))::float8`,
    })
    .from(schema.companies)
    .innerJoin(schema.categories, eq(schema.companies.categoryId, schema.categories.id))
    .leftJoin(c, and(eq(c.companyId, schema.companies.id), isNull(c.hiddenAt)))
    .leftJoin(r, eq(r.complaintId, c.id))
    .where(slug ? eq(schema.companies.slug, slug) : undefined)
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

export async function getRatings(limit = 5): Promise<Ratings> {
  const rows = await statsRows();
  const ranked = rankCompanies(rows);
  const silent = rows
    .filter((s) => s.unanswered > 0)
    .sort(
      (a, b) =>
        b.unanswered - a.unanswered || (b.medianWaitHours ?? 0) - (a.medianWaitHours ?? 0),
    );
  return { best: ranked.slice(0, limit), silent: silent.slice(0, limit) };
}
