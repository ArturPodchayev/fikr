import "server-only";
import { asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import type { Catalog } from "./match";

export * from "./match";

const TTL_MS = 5 * 60_000;
let cache: { at: number; catalog: Catalog } | undefined;

/** Справочник компаний и тем с кэшем на 5 минут (меняется редко). */
export async function getCatalog(): Promise<Catalog> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.catalog;
  const db = getDb();

  const [companyRows, aliasRows, topicRows] = await Promise.all([
    db
      .select({
        id: schema.companies.id,
        slug: schema.companies.slug,
        name: schema.companies.name,
        category: schema.categories.slug,
      })
      .from(schema.companies)
      .innerJoin(schema.categories, eq(schema.companies.categoryId, schema.categories.id))
      .orderBy(asc(schema.companies.name)),
    db
      .select({
        companyId: schema.companyAliases.companyId,
        alias: schema.companyAliases.alias,
      })
      .from(schema.companyAliases),
    db
      .select({
        id: schema.topics.id,
        slug: schema.topics.slug,
        nameUz: schema.topics.nameUz,
        nameRu: schema.topics.nameRu,
        category: schema.categories.slug,
      })
      .from(schema.topics)
      .leftJoin(schema.categories, eq(schema.topics.categoryId, schema.categories.id)),
  ]);

  const aliases = new Map<string, string[]>();
  for (const a of aliasRows) {
    aliases.set(a.companyId, [...(aliases.get(a.companyId) ?? []), a.alias]);
  }

  const catalog: Catalog = {
    companies: companyRows.map((c) => ({ ...c, aliases: aliases.get(c.id) ?? [c.name] })),
    topics: topicRows,
  };
  cache = { at: Date.now(), catalog };
  return catalog;
}
