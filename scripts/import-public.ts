/**
 * Перенос отзывов из открытых источников (экспорт Telegram-чата с репостами
 * из Facebook-группы потребителей).
 *
 *   npm run reviews:import -- --file "<путь к result.json>" --dry
 *   npm run reviews:import -- --file "<путь к result.json>"
 *
 * Что делает: отбирает посты (public-import.ts) → маскирует ПДн → классифицирует
 * и прогоняет через арбитра (дело / сигнал / не публикуем) → создаёт жалобу
 * с источником и ссылкой. Автора у нас нет: все такие жалобы висят на одном
 * служебном аккаунте (is_demo), в счётчики пользователей и в рейтинг не идут,
 * на сайте несут плашку «Из открытых источников».
 *
 * Фото из экспорта не переносятся: там бывают ФИО, номера карт и чеки.
 * Идемпотентность — по ссылке на пост (уникальный индекс complaints.source_url).
 */
import { readFileSync } from "node:fs";
import { config } from "dotenv";
config({ path: ".env.local" });

interface Args {
  file: string;
  from: string;
  since: string;
  until: string;
  dry: boolean;
  limit: number;
}

function parseArgs(argv: string[]): Args {
  const get = (name: string, fallback: string) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 && argv[i + 1] ? argv[i + 1]! : fallback;
  };
  return {
    file: get("file", ""),
    from: get("from", "Julia Ivanova"),
    since: get("since", "2026-12-19T17:37"),
    until: get("until", "2026-12-19T18:14:59"),
    dry: argv.includes("--dry"),
    limit: Number(get("limit", "0")) || 0,
  };
}

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s).replace(/\s+/g, " ");

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.file) {
    console.error('Укажите файл: npm run reviews:import -- --file "<путь к result.json>" --dry');
    process.exit(1);
  }

  const { and, eq, inArray, isNotNull } = await import("drizzle-orm");
  const { getDb, schema } = await import("@/server/db");
  const { getCatalog, findCompanyMentions } = await import("@/server/companies/catalog");
  const { classifyComplaint } = await import("@/server/ai/classify");
  const { publishDecision } = await import("@/server/ai/complaint-kind");
  const { COMPANY_CONFIDENCE_THRESHOLD } = await import("@/server/ai/types");
  const { maskPii } = await import("@/server/moderation/pii");
  const { createComplaint } = await import("@/server/complaints/create");
  const { pickCandidates } = await import("@/server/complaints/public-import");
  const { NEW_COMPANIES, EXTRA_ALIASES, COMPANY_BY_POST, SKIP_POSTS, PUBLIC_SOURCE_NAME } =
    await import("./import-public-data");

  const db = getDb();
  const raw = JSON.parse(readFileSync(args.file, "utf8")) as { messages?: unknown };
  const messages = Array.isArray(raw.messages) ? (raw.messages as Parameters<typeof pickCandidates>[0]) : [];
  const { candidates, skipped } = pickCandidates(messages, args);
  const picked = args.limit ? candidates.slice(0, args.limit) : candidates;

  // Компании, которых в справочнике нет: в dry только показываем, что создадим.
  const existing = await db.select({ slug: schema.companies.slug }).from(schema.companies);
  const known = new Set(existing.map((c) => c.slug));
  const toCreate = NEW_COMPANIES.filter((c) => !known.has(c.slug));

  if (!args.dry && toCreate.length) {
    const cats = await db.select({ id: schema.categories.id, slug: schema.categories.slug }).from(schema.categories);
    const catId = new Map(cats.map((c) => [c.slug, c.id]));
    for (const c of toCreate) {
      const categoryId = catId.get(c.category);
      if (!categoryId) throw new Error(`нет отрасли ${c.category} для ${c.slug}`);
      await db.insert(schema.companies).values({ slug: c.slug, name: c.name, categoryId }).onConflictDoNothing();
    }
  }
  if (!args.dry) {
    // Варианты написания: нужны и живому поиску, не только импорту.
    const rows = await db.select({ id: schema.companies.id, slug: schema.companies.slug }).from(schema.companies);
    const companyId = new Map(rows.map((r) => [r.slug, r.id]));
    const aliasValues = [...NEW_COMPANIES.map((c) => ({ slug: c.slug, aliases: c.aliases })), ...EXTRA_ALIASES]
      .flatMap(({ slug, aliases }) =>
        companyId.has(slug) ? aliases.map((alias) => ({ companyId: companyId.get(slug)!, alias })) : [],
      );
    if (aliasValues.length) await db.insert(schema.companyAliases).values(aliasValues).onConflictDoNothing();
  }

  const catalog = await getCatalog();
  // В dry-прогоне компании ещё не созданы — подставляем их в справочник для разбора.
  if (args.dry) {
    for (const c of toCreate) {
      catalog.companies.push({ id: `new:${c.slug}`, slug: c.slug, name: c.name, category: c.category, aliases: [c.name, ...c.aliases] });
    }
    for (const { slug, aliases } of EXTRA_ALIASES) {
      const company = catalog.companies.find((c) => c.slug === slug);
      if (company) company.aliases = [...new Set([...company.aliases, ...aliases])];
    }
  }

  const topics = await db.select({ id: schema.topics.id, slug: schema.topics.slug }).from(schema.topics);
  const topicId = new Map(topics.map((t) => [t.slug, t.id]));

  const urls = picked.map((p) => p.url);
  const already = urls.length
    ? await db
        .select({ url: schema.complaints.sourceUrl })
        .from(schema.complaints)
        .where(and(isNotNull(schema.complaints.sourceUrl), inArray(schema.complaints.sourceUrl, urls)))
    : [];
  const imported = new Set(already.map((r) => r.url));

  let authorId: string | null = null;
  async function systemAuthorId(): Promise<string> {
    if (authorId) return authorId;
    const [found] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(and(eq(schema.users.firstName, PUBLIC_SOURCE_NAME), eq(schema.users.isDemo, true)))
      .limit(1);
    if (found) return (authorId = found.id);
    const [made] = await db
      .insert(schema.users)
      .values({ firstName: PUBLIC_SOURCE_NAME, lang: "ru", isDemo: true })
      .returning({ id: schema.users.id });
    return (authorId = made!.id);
  }

  interface Row {
    id: number;
    company: string;
    isNew: boolean;
    kind: string;
    text: string;
    url: string;
    note: string;
  }
  const rows: Row[] = [];
  const dropped: { id: number; reason: string; preview: string }[] = [];

  for (const cand of picked) {
    const skipReason = SKIP_POSTS[cand.url];
    if (skipReason) {
      dropped.push({ id: cand.id, reason: skipReason, preview: cut(cand.text, 60) });
      continue;
    }
    if (imported.has(cand.url)) {
      dropped.push({ id: cand.id, reason: "уже импортирован", preview: cut(cand.text, 60) });
      continue;
    }
    const masked = maskPii(cand.text);
    const classification = await classifyComplaint(masked.text, catalog, { useLlm: true });
    const mentioned = findCompanyMentions(masked.text, catalog);
    const slug =
      COMPANY_BY_POST[cand.url] ??
      (classification.companyConfidence >= COMPANY_CONFIDENCE_THRESHOLD && classification.companySlug
        ? classification.companySlug
        : (mentioned[0]?.company.slug ?? null));
    if (!slug) {
      dropped.push({ id: cand.id, reason: "компания не определена", preview: cut(cand.text, 60) });
      continue;
    }
    const decision = publishDecision(classification.features, true);
    if ("refuse" in decision) {
      dropped.push({ id: cand.id, reason: `арбитр: ${decision.refuse}`, preview: cut(cand.text, 60) });
      continue;
    }

    const company = catalog.companies.find((c) => c.slug === slug)!;
    const isNew = !known.has(slug);
    const maskedKinds = Object.entries(masked.found)
      .filter(([, n]) => n > 0)
      .map(([kind, n]) => `${kind}×${n}`);
    const note = [
      maskedKinds.length ? `маска: ${maskedKinds.join(",")}` : "",
      cand.hasPhoto ? "фото не переносим" : "",
    ]
      .filter(Boolean)
      .join("; ");
    rows.push({
      id: cand.id,
      company: company.name,
      isNew,
      kind: decision.kind,
      text: cut(cand.text, 80),
      url: cand.url,
      note,
    });

    if (args.dry) continue;

    const created = await createComplaint({
      authorId: await systemAuthorId(),
      companyId: company.id,
      topicId: topicId.get(classification.topicSlug) ?? topicId.get("other") ?? null,
      lang: /[а-яё]/i.test(cand.text) ? "ru" : "uz",
      source: "web",
      rawText: cand.text,
      classification: { ...classification, companySlug: slug },
      kind: decision.kind,
      publicSource: { name: PUBLIC_SOURCE_NAME, url: cand.url },
    });
    // Дата отзыва — время поста из экспорта (Ташкент); даты самой публикации в FB в экспорте нет.
    await db
      .update(schema.complaints)
      .set({ createdAt: new Date(`${cand.date}+05:00`) })
      .where(eq(schema.complaints.id, created.id));
    rows[rows.length - 1]!.note = [note, `#${created.number}`].filter(Boolean).join("; ");
  }

  console.log(args.dry ? "\nDRY-RUN, ничего не записано\n" : "\nИМПОРТ ВЫПОЛНЕН\n");
  console.log("компания                        | тип    | текст");
  console.log("-".repeat(110));
  for (const r of rows) {
    const company = `${r.company}${r.isNew ? " (новая)" : " (есть)"}`;
    console.log(`${company.padEnd(31)} | ${r.kind.padEnd(6)} | ${r.text}${r.note ? `   [${r.note}]` : ""}`);
  }
  console.log(`\nвсего к импорту: ${rows.length}`);
  if (toCreate.length) console.log(`новые компании: ${toCreate.map((c) => `${c.name} (${c.category})`).join(", ")}`);
  if (dropped.length) {
    console.log(`\nпропущены (${dropped.length}):`);
    for (const d of dropped) console.log(`  ${d.id}: ${d.reason} — ${d.preview}`);
  }
  const bySkip = skipped.reduce<Record<string, number>>((acc, s) => ({ ...acc, [s.reason]: (acc[s.reason] ?? 0) + 1 }), {});
  console.log(`\nне прошли отбор: ${JSON.stringify(bySkip)}`);
  process.exit(0);
}

void main();
