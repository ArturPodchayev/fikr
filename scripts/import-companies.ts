/**
 * Импорт банков из data/fikr_companies_uz.json (идемпотентно).
 *   npm run companies:import
 *
 * - upsert компании по slug (существующие из seed обновляются, без дублей);
 * - алиасы для классификатора добавляются, старые не удаляются;
 * - по одному неподтверждённому сотруднику на банк: <slug>@cabinet.fikr.uz,
 *   пароль — только в data/cabinet-credentials.local.csv (в .gitignore).
 *   Существующему сотруднику пароль не меняем, если он уже есть в CSV.
 * TBC Bank не трогаем вообще. Жалоб не создаём.
 */
import { config } from "dotenv";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
config({ path: ".env.local" });

const DATA = "data/fikr_companies_uz.json";
const CREDENTIALS = "data/cabinet-credentials.local.csv";
const SKIP_SLUGS = new Set(["tbc-bank"]);

interface SourceCompany {
  id: string;
  category: string;
  brand: string;
  legal_name: string;
  website: string;
  logo_url: string;
  description: string;
  flags: string;
}

function readCredentials(): Map<string, { email: string; password: string }> {
  const out = new Map<string, { email: string; password: string }>();
  if (!existsSync(CREDENTIALS)) return out;
  for (const line of readFileSync(CREDENTIALS, "utf8").split(/\r?\n/).slice(1)) {
    const [slug, , email, password] = line.split(",");
    if (slug && email && password) out.set(slug, { email, password });
  }
  return out;
}

async function main() {
  const { and, eq, inArray } = await import("drizzle-orm");
  const { getDb, schema } = await import("@/server/db");
  const { hashPassword, generatePassword } = await import("@/server/auth/password");
  const { BANK_MAP, legalCore, parseFlags } = await import("./bank-aliases");
  const db = getDb();

  const source = (JSON.parse(readFileSync(DATA, "utf8")) as SourceCompany[]).filter(
    (c) => c.category === "Банк",
  );
  const unmapped = source.filter((c) => !BANK_MAP[c.id] && c.id !== "tbc-bank");
  if (unmapped.length) throw new Error(`нет slug для: ${unmapped.map((c) => c.id).join(", ")}`);

  const [bank] = await db
    .select({ id: schema.categories.id })
    .from(schema.categories)
    .where(eq(schema.categories.slug, "bank"));
  if (!bank) throw new Error("нет категории bank — сначала npm run db:seed");

  const credentials = readCredentials();
  let created = 0;
  let updated = 0;
  let aliasesAdded = 0;
  let membersCreated = 0;
  let passwordsReset = 0;

  for (const src of source) {
    const map = BANK_MAP[src.id];
    if (!map || SKIP_SLUGS.has(map.slug)) continue;

    const values = {
      name: src.brand.trim(),
      legalName: src.legal_name.trim(),
      website: src.website.trim() || null,
      logoUrl: src.logo_url.trim() || null,
      descriptionRu: src.description.trim() || null,
      flags: parseFlags(src.flags),
      categoryId: bank.id,
    };

    const [existing] = await db
      .select({ id: schema.companies.id })
      .from(schema.companies)
      .where(eq(schema.companies.slug, map.slug));
    let companyId: string;
    if (existing) {
      await db.update(schema.companies).set(values).where(eq(schema.companies.id, existing.id));
      companyId = existing.id;
      updated++;
    } else {
      const [row] = await db
        .insert(schema.companies)
        .values({ slug: map.slug, ...values })
        .returning({ id: schema.companies.id });
      companyId = row!.id;
      created++;
    }

    const aliases = [...new Set([src.brand, legalCore(src.legal_name), ...map.aliases].filter((a): a is string => Boolean(a?.trim())).map((a) => a.trim()))];
    const added = await db
      .insert(schema.companyAliases)
      .values(aliases.map((alias) => ({ companyId, alias })))
      .onConflictDoNothing()
      .returning({ id: schema.companyAliases.id });
    aliasesAdded += added.length;

    const email = `${map.slug}@cabinet.fikr.uz`;
    const [member] = await db
      .select({ id: schema.businessMembers.id })
      .from(schema.businessMembers)
      .where(and(eq(schema.businessMembers.email, email), eq(schema.businessMembers.companyId, companyId)));
    if (!member) {
      const password = generatePassword();
      await db.insert(schema.businessMembers).values({
        companyId,
        email,
        passwordHash: await hashPassword(password),
        name: values.name,
        role: "owner",
      });
      credentials.set(map.slug, { email, password });
      membersCreated++;
    } else if (!credentials.has(map.slug)) {
      // Сотрудник есть, а пароля в локальном файле нет — выдаём новый.
      const password = generatePassword();
      await db
        .update(schema.businessMembers)
        .set({ passwordHash: await hashPassword(password) })
        .where(eq(schema.businessMembers.id, member.id));
      credentials.set(map.slug, { email, password });
      passwordsReset++;
    }
  }

  const names = await db
    .select({ slug: schema.companies.slug, name: schema.companies.name })
    .from(schema.companies)
    .where(inArray(schema.companies.slug, [...credentials.keys()]));
  const nameOf = new Map(names.map((n) => [n.slug, n.name]));
  const csv = [
    "slug,name,email,password",
    ...[...credentials.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([slug, c]) => [slug, (nameOf.get(slug) ?? "").replace(/,/g, " "), c.email, c.password].join(",")),
  ].join("\n");
  writeFileSync(CREDENTIALS, `${csv}\n`, "utf8");

  console.log(
    `банки: создано ${created}, обновлено ${updated}; алиасов добавлено ${aliasesAdded}; ` +
      `кабинетов создано ${membersCreated}, паролей выдано заново ${passwordsReset}; логины → ${CREDENTIALS}`,
  );
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
