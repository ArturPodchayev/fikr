/**
 * Импорт отзывов о банках из открытых источников (market-*.xlsx)
 * в таблицу market_reviews. Идемпотентен: ключ строки — сегмент + номер.
 *
 *   npm run market:import -- [путь.xlsx] [--segment=business|retail] [--dry]
 *                           [--sheet=«лист»] [--key=имя] [--posts]
 *
 * --key добавляет префикс к ключу строки: номера в выгрузках начинаются с 1,
 * и без префикса новый файл затёр бы строки старого. --posts читает лист
 * соцсети: там колонки называются иначе («Бренд», «Текст поста»), оценки нет,
 * зато есть тип поста. Колонку «Автор» не читаем вовсе: ник автора не храним.
 *
 * Текст отзыва и ссылку переносим: блок «Голос клиента» показывает их только
 * в кабинете компании и через maskPii. На публичные страницы они не попадают.
 * Банки сопоставляются с нашими компаниями по названию, слагу и алиасам;
 * несопоставленные печатаются списком и сохраняются без company_id.
 */
import { readFile } from "node:fs/promises";
import { Pool } from "pg";
import { config } from "dotenv";
import * as XLSX from "xlsx";
import {
  MARKET_CATEGORIES,
  POST_KINDS,
  SEGMENTS,
  type MarketCategory,
  type PostKind,
  type Segment,
  type Sentiment,
} from "@/server/cabinet/market-metrics";

config({ path: ".env.local" });

const DEFAULT_SHEET = "Все отзывы";
const DEFAULT_FILE: Record<Segment, string> = {
  business: "data/market-reviews-2026.xlsx",
  retail: "data/market-retail-2026.xlsx",
  payments: "data/market-payments-2026.xlsx",
  telecom: "data/market-payments-2026.xlsx",
};

/**
 * В выгрузке платёжных сервисов лежит и оператор связи: сегмент берём по
 * компании, а не по файлу, иначе Beeline сравнивался бы с Payme и Click.
 */
const SEGMENT_BY_COMPANY: Record<string, Segment> = {
  // Платёжные сервисы встречаются и в выгрузке соцсетей, где основной сегмент —
  // розница: Payme и Click сравниваются между собой, а не с банками.
  payme: "payments",
  click: "payments",
  clicksuperapp: "payments",
  imanpay: "payments",
  // IMAN Invest — розничное приложение: сравниваем с Uzum, Alif и Ipak, и за год виден обвал после 26.10.
  imaninvest: "retail",
  imanum: "retail",
  beeline: "telecom",
  beelineuzbekistan: "telecom",
  ucell: "telecom",
  mobiuz: "telecom",
  uzmobile: "telecom",
  uztelecom: "telecom",
};

/** Темы из таблиц → слаги. Новое название попадёт в other и будет в логе. */
const CATEGORY_BY_LABEL: Record<string, MarketCategory> = {
  // Бизнес-выгрузка.
  "Общая похвала без деталей": "praise",
  "Стабильность, сбои и скорость": "stability",
  "Поддержка и обслуживание": "support",
  "Вход, регистрация и авторизация": "login",
  "Интерфейс и функциональность": "ui",
  "Общий негатив без деталей": "negative",
  "Обновления приложения": "updates",
  "Платежи и переводы": "payments",
  "Кредиты, депозиты и онлайн-продукты": "credit",
  "Открытие счёта и онбординг": "onboarding",
  "Зарплатный проект и корпоративные карты": "payroll",
  "Тарифы и комиссии": "fees",
  "Выписки, документы и интеграции (1С, налоги)": "documents",
  "Блокировки счетов и ограничения": "blocks",
  "Валютные операции и ВЭД": "fx",
  // Розничная выгрузка.
  "Вход, регистрация и идентификация": "login",
  "Кредиты, рассрочка и взыскание": "credit",
  Карты: "cards",
  "Переводы и платежи": "payments",
  "Вклады, кешбэк и бонусы": "savings",
  "Блокировки, безопасность и мошенничество": "blocks",
  "Валюта и международные переводы": "fx",
  "Отделения, банкоматы и наличные": "branches",
  // Платёжные сервисы и связь.
  "Качество связи и интернета": "network",
  Роуминг: "network",
  "Стабильность приложения": "stability",
  "Тарифы, пакеты и цены": "plans",
  "SIM, eSIM и номер": "sim",
  "Офисы и обслуживание": "offices",
  "Баланс, списания и платные услуги": "charges",
  "Платежи и переводы в приложении": "payments",
  // Инвестиции и исламские финансы (IMAN Invest).
  "Вывод средств и возврат инвестиций": "withdrawal",
  "Доверие, мошенничество и шариатский спор": "trust",
  "Доходность и условия инвестирования": "returns",
  "Рассрочка IMAN Nasiya и заказы": "nasiya",
  // Соцсети: пост может вообще ни о чём не говорить по существу.
  "Общее упоминание без деталей": "other",
  "Не по теме / не о банкинге": "other",
};

/** Тип поста из выгрузки соцсети → слаг. */
const POST_KIND_BY_LABEL: Record<string, PostKind> = {
  жалоба: "complaint",
  "вопрос / просьба совета": "question",
  "отзыв / мнение": "opinion",
};

const SENTIMENT_BY_LABEL: Record<string, Sentiment> = {
  позитив: "positive",
  негатив: "negative",
  "нейтрально/смешанно": "neutral",
  // В соцсетях оценок нет, тональность проставлена по тексту и разнесена на
  // две метки; для наших цифр обе — «не негатив и не позитив».
  нейтрально: "neutral",
  смешанно: "neutral",
};

/**
 * Колонка с названием компании и колонка с ответом в выгрузках называются
 * по-разному («Банк» / «Компания», «Ответ банка» / «Ответ компании»).
 */
interface Row {
  "№": number | string;
  Дата: string;
  Источник: string;
  Банк?: string;
  Компания?: string;
  "Продукт / точка"?: string;
  Оценка?: number | string;
  Язык?: string;
  Тональность: string;
  Категория: string;
  "Доп. категория"?: string;
  "Ответ банка"?: string;
  "Ответ компании"?: string;
  "Текст отзыва (оригинал)"?: string;
  // Соцсети. Колонку «Автор» не объявляем: ник автора мы не храним.
  Бренд?: string;
  "Тип поста"?: string;
  "Ответ бренда в выдаче"?: string;
  "Текст поста (оригинал)"?: string;
}

/** Максимум символов текста: цитату всё равно режем до 120 при показе. */
const MAX_TEXT = 600;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9а-яё]+/gi, "");

/** Названия в выгрузках гуляют: «Ipak Yuli» и «Ipak Yuli Bank» — один банк. */
function matchKeys(name: string): string[] {
  const base = norm(name);
  return [base, base.replace(/(bank|банк|банки)$/, ""), `${base}bank`];
}

/** Адреса гиперссылок колонки по номеру строки из столбца «№». */
function hyperlinks(sheet: XLSX.WorkSheet, column: string): Map<string, string> {
  const range = XLSX.utils.decode_range(sheet["!ref"] ?? "A1");
  const at = (r: number, c: number) => sheet[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
  let linkCol = -1;
  let numberCol = -1;
  for (let c = range.s.c; c <= range.e.c; c++) {
    const header = cell(at(range.s.r, c)?.v);
    if (header === column) linkCol = c;
    if (header === "№") numberCol = c;
  }
  const out = new Map<string, string>();
  if (linkCol < 0 || numberCol < 0) return out;
  for (let r = range.s.r + 1; r <= range.e.r; r++) {
    const target = at(r, linkCol)?.l?.Target;
    const number = cell(at(r, numberCol)?.v);
    if (target && number) out.set(number, target);
  }
  return out;
}

/**
 * «В ответ @nick» в начале поста — это ник автора, которому отвечают, а ников
 * мы не храним. Остальные упоминания в тексте (обычно аккаунты самих брендов)
 * остаются: без них пост теряет смысл.
 */
const dropReplyTo = (text: string) => text.replace(/^В ответ\s+@[\wа-яё.]+\s*/iu, "");

function cell(value: unknown): string {
  return value === null || value === undefined ? "" : String(value).trim();
}

function parseRating(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) && n >= 1 && n <= 5 ? Math.round(n) : null;
}

/** Дата из таблицы: строка YYYY-MM-DD либо серийный номер Excel. */
function parseDate(value: unknown): string | null {
  const text = cell(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const serial = Number(value);
  if (Number.isFinite(serial) && serial > 20000) {
    const ms = Math.round((serial - 25569) * 86400 * 1000);
    return new Date(ms).toISOString().slice(0, 10);
  }
  return null;
}

interface Prepared {
  externalId: string;
  source: string;
  bankName: string;
  companyId: string | null;
  product: string | null;
  reviewedOn: string;
  rating: number | null;
  lang: string | null;
  sentiment: Sentiment;
  category: MarketCategory;
  categoryExtra: MarketCategory | null;
  postKind: PostKind | null;
  answered: boolean;
  segment: Segment;
  text: string | null;
  url: string | null;
}

const COLUMNS = 16;
/** Строк в одном INSERT: 500 × 13 параметров — заметно ниже лимита Postgres. */
const CHUNK = 500;

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const dry = args.includes("--dry");
  const posts = args.includes("--posts");
  const sheetName = args.find((a) => a.startsWith("--sheet="))?.slice("--sheet=".length) ?? DEFAULT_SHEET;
  const key = args.find((a) => a.startsWith("--key="))?.slice("--key=".length) ?? null;
  const segmentArg = args.find((a) => a.startsWith("--segment="))?.split("=")[1] ?? "business";
  if (!(SEGMENTS as readonly string[]).includes(segmentArg)) {
    throw new Error(`сегмент может быть ${SEGMENTS.join(" или ")}, а не «${segmentArg}»`);
  }
  const segment = segmentArg as Segment;
  const file = args.find((a) => !a.startsWith("--")) ?? DEFAULT_FILE[segment];

  const book = XLSX.read(await readFile(file));
  const sheet = book.Sheets[sheetName];
  if (!sheet) throw new Error(`лист «${sheetName}» не найден: ${book.SheetNames.join(", ")}`);
  const rows = XLSX.utils.sheet_to_json<Row>(sheet, { defval: null });
  // Колонка «Ссылка» — гиперссылка Excel: в значении лежит слово «Открыть»,
  // адрес приходится доставать из самой ячейки.
  const urls = hyperlinks(sheet, "Ссылка");

  const pool = new Pool({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL, max: 3 });
  const companies = await pool.query<{ id: string; slug: string; name: string; aliases: string[] }>(`
    select c.id, c.slug, c.name,
           coalesce(array_agg(a.alias) filter (where a.alias is not null), '{}') as aliases
    from companies c left join company_aliases a on a.company_id = c.id
    group by c.id`);

  const byKey = new Map<string, { id: string; slug: string }>();
  for (const c of companies.rows) {
    const entry = { id: c.id, slug: c.slug };
    for (const key of [c.name, c.slug, ...c.aliases]) byKey.set(norm(key), entry);
  }
  const findCompany = (name: string) => {
    for (const key of matchKeys(name)) {
      const hit = byKey.get(key);
      if (hit) return hit;
    }
    return undefined;
  };

  const unmatched = new Map<string, number>();
  const unknownCategories = new Map<string, number>();
  const unknownKinds = new Map<string, number>();
  const skipped: string[] = [];
  const prepared: Prepared[] = [];

  for (const row of rows) {
    const number = cell(row["№"]);
    const bankName = cell(row["Банк"]) || cell(row["Компания"]) || cell(row["Бренд"]);
    const reviewedOn = parseDate(row["Дата"]);
    const sentiment = SENTIMENT_BY_LABEL[cell(row["Тональность"])];
    if (!number || !bankName || !reviewedOn || !sentiment) {
      skipped.push(`${number || "?"} ${bankName || "?"}: нет даты, банка или тональности`);
      continue;
    }

    const label = cell(row["Категория"]);
    const category = CATEGORY_BY_LABEL[label];
    if (!category && label) unknownCategories.set(label, (unknownCategories.get(label) ?? 0) + 1);
    const extraLabel = cell(row["Доп. категория"]);
    const categoryExtra = extraLabel ? (CATEGORY_BY_LABEL[extraLabel] ?? null) : null;
    if (!categoryExtra && extraLabel) unknownCategories.set(extraLabel, (unknownCategories.get(extraLabel) ?? 0) + 1);

    const kindLabel = cell(row["Тип поста"]);
    const postKind = kindLabel ? (POST_KIND_BY_LABEL[kindLabel] ?? null) : null;
    if (kindLabel && !postKind) unknownKinds.set(kindLabel, (unknownKinds.get(kindLabel) ?? 0) + 1);

    const company = findCompany(bankName);
    if (!company) unmatched.set(bankName, (unmatched.get(bankName) ?? 0) + 1);
    const rowSegment = SEGMENT_BY_COMPANY[norm(bankName)] ?? segment;

    prepared.push({
      externalId: key ? `${key}:${rowSegment}:${number}` : `${rowSegment}:${number}`,
      source: cell(row["Источник"]) || "неизвестно",
      bankName,
      companyId: company?.id ?? null,
      product: cell(row["Продукт / точка"]) || null,
      reviewedOn,
      rating: parseRating(row["Оценка"]),
      lang: cell(row["Язык"]) || null,
      sentiment,
      category: category ?? "other",
      categoryExtra,
      postKind,
      answered:
        (cell(row["Ответ банка"]) || cell(row["Ответ компании"]) || cell(row["Ответ бренда в выдаче"]))
          .toLowerCase() === "да",
      segment: rowSegment,
      text:
        dropReplyTo(cell(row["Текст отзыва (оригинал)"]) || cell(row["Текст поста (оригинал)"])).slice(
          0,
          MAX_TEXT,
        ) || null,
      url: urls.get(number) ?? null,
    });
  }

  const banks = new Map<string, number>();
  for (const p of prepared) banks.set(p.bankName, (banks.get(p.bankName) ?? 0) + 1);

  console.log(
    `${dry ? "СУХОЙ ПРОГОН" : "ИМПОРТ"} (${segment}, ${file}, лист «${sheetName}»${key ? `, ключ ${key}:` : ""}): строк в листе ${rows.length}, к записи ${prepared.length}`,
  );
  console.log(`банков ${banks.size}, из них не сопоставлено ${unmatched.size}`);
  console.log("\nкомпания                  отзывов  сегмент     в справочнике");
  console.log("-".repeat(70));
  for (const [name, n] of [...banks.entries()].sort((a, b) => b[1] - a[1])) {
    const seg = SEGMENT_BY_COMPANY[norm(name)] ?? segment;
    console.log(
      `${name.padEnd(26)}${String(n).padStart(6)}  ${seg.padEnd(10)}  ${findCompany(name)?.slug ?? "— НЕ СОПОСТАВЛЕН"}`,
    );
  }
  if (posts) {
    const kinds = new Map<string, number>();
    for (const p of prepared) kinds.set(p.postKind ?? "—", (kinds.get(p.postKind ?? "—") ?? 0) + 1);
    console.log(`\nтипы постов: ${[...kinds.entries()].map(([k, n]) => `${k} ${n}`).join(", ")}`);
  }
  if (unknownKinds.size) {
    console.log("\nнеизвестные типы постов (записаны как пусто):");
    for (const [label, n] of unknownKinds) console.log(`  ${label}: ${n}`);
  }
  if (unknownCategories.size) {
    console.log("\nнеизвестные темы (ушли в other):");
    for (const [label, n] of unknownCategories) console.log(`  ${label}: ${n}`);
  }
  if (skipped.length) {
    console.log(`\nпропущено строк: ${skipped.length}`);
    for (const s of skipped.slice(0, 10)) console.log(`  ${s}`);
  }

  if (dry) {
    console.log("\nЗапуск без --dry запишет строки в market_reviews.");
    await pool.end();
    return;
  }

  let written = 0;
  for (let start = 0; start < prepared.length; start += CHUNK) {
    const chunk = prepared.slice(start, start + CHUNK);
    const values = chunk
      .map((_, i) => `(${Array.from({ length: COLUMNS }, (__, k) => `$${i * COLUMNS + k + 1}`).join(",")})`)
      .join(",");
    const params = chunk.flatMap((p) => [
      p.externalId, p.source, p.bankName, p.companyId, p.product, p.reviewedOn,
      p.rating, p.lang, p.sentiment, p.category, p.categoryExtra, p.postKind, p.answered, p.segment,
      p.text, p.url,
    ]);
    const res = await pool.query(
      `insert into market_reviews
         (external_id, source, bank_name, company_id, product, reviewed_on, rating, lang, sentiment, category, category_extra, post_kind, answered, segment, text, url)
       values ${values}
       on conflict (external_id) do update set
         source = excluded.source, bank_name = excluded.bank_name, company_id = excluded.company_id,
         product = excluded.product, reviewed_on = excluded.reviewed_on, rating = excluded.rating,
         lang = excluded.lang, sentiment = excluded.sentiment, category = excluded.category,
         category_extra = excluded.category_extra, post_kind = excluded.post_kind,
         answered = excluded.answered, segment = excluded.segment,
         text = excluded.text, url = excluded.url`,
      params,
    );
    written += res.rowCount ?? 0;
    process.stdout.write(`\rзаписано ${written} / ${prepared.length}`);
  }
  const total = await pool.query<{ segment: string; n: string }>(
    "select segment, count(*)::text as n from market_reviews group by segment order by 1",
  );
  console.log(`\nвсего в таблице: ${total.rows.map((r) => `${r.segment} ${r.n}`).join(", ")}`);
  await pool.end();
}

// Слаги тем и типов постов должны совпадать со списками в market-metrics.
for (const slug of Object.values(CATEGORY_BY_LABEL)) {
  if (!(MARKET_CATEGORIES as readonly string[]).includes(slug)) {
    throw new Error(`неизвестный слаг темы: ${slug}`);
  }
}
for (const slug of Object.values(POST_KIND_BY_LABEL)) {
  if (!(POST_KINDS as readonly string[]).includes(slug)) {
    throw new Error(`неизвестный тип поста: ${slug}`);
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
