/**
 * Идемпотентный сид справочников: отрасли, темы, компании, алиасы.
 *   npm run db:seed
 */
import { config } from "dotenv";

config({ path: ".env.local" });

async function main() {
  // Импорт после dotenv, чтобы env.ts увидел переменные.
  const { getDb, schema } = await import("../src/server/db/index");
  const { CATEGORIES, COMPANIES, TOPICS } = await import(
    "../src/server/db/seed-data"
  );
  const db = getDb();

  await db
    .insert(schema.categories)
    .values(CATEGORIES)
    .onConflictDoNothing({ target: schema.categories.slug });

  const cats = await db.select().from(schema.categories);
  const catId = new Map(cats.map((c) => [c.slug, c.id]));
  const requireCat = (slug: string) => {
    const id = catId.get(slug);
    if (id === undefined) throw new Error(`Неизвестная отрасль ${slug}`);
    return id;
  };

  await db
    .insert(schema.topics)
    .values(
      TOPICS.map((t) => ({
        slug: t.slug,
        nameUz: t.nameUz,
        nameRu: t.nameRu,
        categoryId: t.category ? requireCat(t.category) : null,
      })),
    )
    .onConflictDoNothing({ target: schema.topics.slug });

  await db
    .insert(schema.companies)
    .values(
      COMPANIES.map((c) => ({
        slug: c.slug,
        name: c.name,
        categoryId: requireCat(c.category),
        isPilot: c.isPilot ?? false,
        descriptionUz: c.descriptionUz,
        descriptionRu: c.descriptionRu,
      })),
    )
    .onConflictDoNothing({ target: schema.companies.slug });

  const companies = await db
    .select({ id: schema.companies.id, slug: schema.companies.slug })
    .from(schema.companies);
  const companyId = new Map(companies.map((c) => [c.slug, c.id]));

  const aliasRows = COMPANIES.flatMap((c) => {
    const id = companyId.get(c.slug);
    if (!id) return [];
    // Само название тоже алиас — так поиск и классификация работают по одной таблице.
    return [...new Set([c.name, ...c.aliases])].map((alias) => ({
      companyId: id,
      alias,
    }));
  });
  await db.insert(schema.companyAliases).values(aliasRows).onConflictDoNothing();

  console.log(
    `seed ok: ${CATEGORIES.length} categories, ${TOPICS.length} topics, ${COMPANIES.length} companies, ${aliasRows.length} aliases`,
  );
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
