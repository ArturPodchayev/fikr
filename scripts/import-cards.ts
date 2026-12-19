/**
 * Импорт упоминаний платёжных систем (Uzcard, Humo, Visa) из market-cards-*.xlsx
 * в таблицу market_card_mentions. Идемпотентен: ключ строки — номер + система.
 *
 *   npm run cards:import -- [путь.xlsx] [--dry] [--sheet=«лист»] [--key=имя] [--posts]
 *
 * --key добавляет префикс к ключу строки: номера в выгрузках начинаются с 1,
 * и без префикса новый файл затёр бы строки старого. --posts читает лист
 * соцсети: система там в колонке «Бренд», тема — из темы поста, есть тип поста
 * и нет оценок. Колонку «Автор» не читаем вовсе: ник автора не храним.
 *
 * Одно упоминание может касаться двух систем сразу («Humo, Visa») — в таком
 * случае пишем две строки, чтобы разрез по системам был честным.
 * Тексты, как и в market_reviews, показываются только в кабинете компании.
 */
import { readFile } from "node:fs/promises";
import { Pool } from "pg";
import { config } from "dotenv";
import * as XLSX from "xlsx";
import {
  CARD_SYSTEMS,
  SOCIAL_SOURCE as SOCIAL,
  CARD_THEMES,
  POST_KINDS,
  type CardSystem,
  type CardTheme,
  type PostKind,
  type Sentiment,
} from "@/server/cabinet/market-metrics";

config({ path: ".env.local" });

const DEFAULT_SHEET = "Упоминания";
const DEFAULT_FILE = "data/market-cards-2026.xlsx";

/** Названия систем в выгрузке → слаги. «Humo (отзыв о HUMO PAY)» — тоже Humo. */
const SYSTEM_BY_LABEL: Record<string, CardSystem> = {
  uzcard: "uzcard",
  humo: "humo",
  visa: "visa",
};

const THEME_BY_LABEL: Record<string, CardTheme> = {
  "Общее упоминание": "general",
  "Выпуск и открытие карты": "issue",
  "Привязка карты к приложению": "link",
  "Сбои, баланс и блокировки": "failures",
  "Переводы и пополнение": "transfers",
  "Комиссии и тарифы": "fees",
  "Оплата за рубежом и онлайн": "abroad",
};

/**
 * В выгрузке соцсети темы те же, что у отзывов о брендах, а не «темы
 * упоминания»: сводим их к нашим темам карт. Чего нет в списке — «общее».
 */
const THEME_BY_CATEGORY: Record<string, CardTheme> = {
  "Переводы и платежи": "transfers",
  "Платежи и переводы": "transfers",
  Карты: "issue",
  "Тарифы и комиссии": "fees",
  "Валюта и международные переводы": "abroad",
  "Стабильность, сбои и скорость": "failures",
  "Блокировки, безопасность и мошенничество": "failures",
  "Вход, регистрация и идентификация": "link",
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
  // В соцсетях оценок нет, тональность проставлена по тексту двумя метками.
  нейтрально: "neutral",
  смешанно: "neutral",
};

/**
 * Приложение из выгрузки → слаг компании. Названия приложений не совпадают с
 * названиями компаний («Tez (Hamkorbank)», «Milliy 2.0 (NBU)»), поэтому здесь
 * ручной словарь; всё, чего в нём нет, пробуем сопоставить по названию.
 */
const COMPANY_BY_APP: Record<string, string> = {
  "humo pay": "humo",
  hamkor: "hamkorbank",
  "tez (hamkorbank)": "hamkorbank",
  "uzum bank": "uzum-bank",
  "tbc bank uzbekistan": "tbc-bank",
  "tbc biznes": "tbc-bank",
  paynet: "paynet",
  "ipak yuli mobile": "ipak-yoli",
  kapitalbank: "kapitalbank",
  alif: "alif",
  "agrobank mobile": "agrobank",
  tenge24: "tenge-bank",
  "zoomrad (aloqabank)": "aloqabank",
  "sqb mobile": "sqb",
  anorbank: "anorbank",
  "ipoteka mobile": "ipoteka-bank",
  "milliy 2.0 (nbu)": "nbu",
  "milliy (nbu)": "nbu",
  trastpay: "trustbank",
  payme: "payme",
  "click superapp": "click",
  infinbank: "infinbank",
  asakabank: "asakabank",
  monix: "ipak-yoli",
};

interface Row {
  "№": number | string;
  Дата: string;
  Источник: string;
  "Приложение / компания": string;
  "Упомянута система": string;
  "Тема упоминания": string;
  Оценка?: number | string;
  Язык?: string;
  Тональность: string;
  "Текст отзыва (оригинал)"?: string;
  "Ответ компании"?: string;
  // Соцсети. Колонку «Автор» не объявляем: ник автора мы не храним.
  Бренд?: string;
  Категория?: string;
  "Тип поста"?: string;
  "Ответ бренда в выдаче"?: string;
  "Текст поста (оригинал)"?: string;
}

const MAX_TEXT = 600;
const COLUMNS = 14;
const CHUNK = 500;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9а-яё]+/gi, "");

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

function parseDate(value: unknown): string | null {
  const text = cell(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const serial = Number(value);
  if (Number.isFinite(serial) && serial > 20000) {
    return new Date(Math.round((serial - 25569) * 86400 * 1000)).toISOString().slice(0, 10);
  }
  return null;
}

/** «Humo, Visa» и «Humo (отзыв о HUMO PAY)» → список слагов систем. */
function systemsOf(label: string): CardSystem[] {
  const out = new Set<CardSystem>();
  for (const part of label.split(",")) {
    const key = part.trim().toLowerCase().split(" ")[0];
    const system = SYSTEM_BY_LABEL[key];
    if (system) out.add(system);
  }
  return [...out];
}

/**
 * «Переводы и пополнение, Сбои, баланс и блокировки» → первая тема: она в
 * выгрузке главная. Делить по запятой нельзя — запятая есть и внутри названия
 * темы, поэтому ищем самое длинное известное название в начале строки.
 */
function themeOf(label: string): CardTheme | null {
  const text = label.trim();
  let best: CardTheme | null = null;
  let bestLength = 0;
  for (const [name, theme] of Object.entries(THEME_BY_LABEL)) {
    if (text.startsWith(name) && name.length > bestLength) {
      best = theme;
      bestLength = name.length;
    }
  }
  return best;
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

interface Prepared {
  externalId: string;
  system: CardSystem;
  appName: string;
  companyId: string | null;
  source: string;
  theme: CardTheme;
  reviewedOn: string;
  rating: number | null;
  lang: string | null;
  sentiment: Sentiment;
  postKind: PostKind | null;
  answered: boolean;
  text: string | null;
  url: string | null;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const dry = args.includes("--dry");
  const posts = args.includes("--posts");
  const sheetName = args.find((a) => a.startsWith("--sheet="))?.slice("--sheet=".length) ?? DEFAULT_SHEET;
  const key = args.find((a) => a.startsWith("--key="))?.slice("--key=".length) ?? "cards";
  const file = args.find((a) => !a.startsWith("--")) ?? DEFAULT_FILE;

  const book = XLSX.read(await readFile(file));
  const sheet = book.Sheets[sheetName];
  if (!sheet) throw new Error(`лист «${sheetName}» не найден: ${book.SheetNames.join(", ")}`);
  const rows = XLSX.utils.sheet_to_json<Row>(sheet, { defval: null });
  const urls = hyperlinks(sheet, "Ссылка");

  const pool = new Pool({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL, max: 3 });
  const companies = await pool.query<{ id: string; slug: string; name: string; aliases: string[] }>(`
    select c.id, c.slug, c.name,
           coalesce(array_agg(a.alias) filter (where a.alias is not null), '{}') as aliases
    from companies c left join company_aliases a on a.company_id = c.id
    group by c.id`);
  const bySlug = new Map(companies.rows.map((c) => [c.slug, c.id]));
  const byKey = new Map<string, string>();
  for (const c of companies.rows) {
    for (const key of [c.name, c.slug, ...c.aliases]) byKey.set(norm(key), c.id);
  }
  /** «Ipak Yuli Bank, отделение (Яндекс id …)» → «Ipak Yuli Bank». */
  const plainName = (app: string) => app.replace(/\(.*$/, "").replace(/,.*$/, "").trim();
  const findCompany = (app: string) => {
    const slug = COMPANY_BY_APP[app.toLowerCase()] ?? COMPANY_BY_APP[plainName(app).toLowerCase()];
    if (slug && bySlug.has(slug)) return bySlug.get(slug) ?? null;
    const base = norm(plainName(app));
    return byKey.get(base) ?? byKey.get(base.replace(/(bank|банк|банки)$/, "")) ?? null;
  };

  const unmatched = new Map<string, number>();
  const matched = new Map<string, boolean>();
  const skipped: string[] = [];
  const prepared: Prepared[] = [];

  for (const row of rows) {
    const number = cell(row["№"]);
    // В соцсети приложения нет: упоминание пришло из ленты, и «где упоминают» —
    // это сама площадка. Компанию при этом ищем по бренду поста.
    const brand = cell(row["Бренд"]);
    const appName = posts ? cell(row["Источник"]) || SOCIAL : cell(row["Приложение / компания"]);
    const reviewedOn = parseDate(row["Дата"]);
    const sentiment = SENTIMENT_BY_LABEL[cell(row["Тональность"])];
    // В соцсети система — это и есть бренд поста, отдельной колонки нет.
    const systems = systemsOf(cell(row["Упомянута система"]) || cell(row["Бренд"]));
    const theme = posts
      ? (THEME_BY_CATEGORY[cell(row["Категория"])] ?? "general")
      : themeOf(cell(row["Тема упоминания"]));
    const kindLabel = cell(row["Тип поста"]);
    const postKind = kindLabel ? (POST_KIND_BY_LABEL[kindLabel] ?? null) : null;
    if (!number || !appName || !reviewedOn || !sentiment || !systems.length || !theme) {
      skipped.push(`${number || "?"} ${appName || "?"}: нет даты, системы, темы или тональности`);
      continue;
    }

    const lookup = posts ? brand : appName;
    const companyId = findCompany(lookup);
    if (!companyId) unmatched.set(lookup, (unmatched.get(lookup) ?? 0) + 1);
    matched.set(appName, (matched.get(appName) ?? false) || Boolean(companyId));

    for (const system of systems) {
      prepared.push({
        externalId: `${key}:${number}`,
        system,
        appName,
        companyId,
        source: cell(row["Источник"]) || "неизвестно",
        theme,
        reviewedOn,
        rating: parseRating(row["Оценка"]),
        lang: cell(row["Язык"]) || null,
        sentiment,
        postKind,
        answered:
          (cell(row["Ответ компании"]) || cell(row["Ответ бренда в выдаче"])).toLowerCase() === "да",
        text:
          dropReplyTo(cell(row["Текст отзыва (оригинал)"]) || cell(row["Текст поста (оригинал)"])).slice(
            0,
            MAX_TEXT,
          ) || null,
        url: urls.get(number) ?? null,
      });
    }
  }

  const perSystem = new Map<string, number>();
  for (const p of prepared) perSystem.set(p.system, (perSystem.get(p.system) ?? 0) + 1);
  const perApp = new Map<string, number>();
  for (const p of prepared) perApp.set(p.appName, (perApp.get(p.appName) ?? 0) + 1);

  console.log(
    `${dry ? "СУХОЙ ПРОГОН" : "ИМПОРТ"} (${file}, лист «${sheetName}», ключ ${key}:): строк в листе ${rows.length}, к записи ${prepared.length}`,
  );
  console.log(`системы: ${[...perSystem.entries()].map(([s, n]) => `${s} ${n}`).join(", ")}`);
  console.log("\nприложение                  строк  компания");
  console.log("-".repeat(62));
  for (const [app, n] of [...perApp.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`${app.slice(0, 26).padEnd(28)}${String(n).padStart(4)}  ${matched.get(app) ? "✓" : "— НЕ СОПОСТАВЛЕНО"}`);
  }
  if (skipped.length) {
    console.log(`\nпропущено строк: ${skipped.length}`);
    for (const s of skipped.slice(0, 10)) console.log(`  ${s}`);
  }

  if (dry) {
    console.log("\nЗапуск без --dry запишет строки в market_card_mentions.");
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
      p.externalId, p.system, p.appName, p.companyId, p.source, p.theme, p.reviewedOn,
      p.rating, p.lang, p.sentiment, p.postKind, p.answered, p.text, p.url,
    ]);
    const res = await pool.query(
      `insert into market_card_mentions
         (external_id, system, app_name, company_id, source, theme, reviewed_on, rating, lang, sentiment, post_kind, answered, text, url)
       values ${values}
       on conflict (external_id, system) do update set
         app_name = excluded.app_name, company_id = excluded.company_id, source = excluded.source,
         theme = excluded.theme, reviewed_on = excluded.reviewed_on, rating = excluded.rating,
         lang = excluded.lang, sentiment = excluded.sentiment, post_kind = excluded.post_kind,
         answered = excluded.answered,
         text = excluded.text, url = excluded.url`,
      params,
    );
    written += res.rowCount ?? 0;
    process.stdout.write(`\rзаписано ${written} / ${prepared.length}`);
  }
  const total = await pool.query<{ system: string; n: string }>(
    "select system, count(*)::text as n from market_card_mentions group by system order by 1",
  );
  console.log(`\nвсего в таблице: ${total.rows.map((r) => `${r.system} ${r.n}`).join(", ")}`);
  await pool.end();
}

// Слаги должны совпадать со списками в market-metrics.
for (const slug of Object.values(SYSTEM_BY_LABEL)) {
  if (!(CARD_SYSTEMS as readonly string[]).includes(slug)) throw new Error(`неизвестная система: ${slug}`);
}
for (const slug of [...Object.values(THEME_BY_LABEL), ...Object.values(THEME_BY_CATEGORY)]) {
  if (!(CARD_THEMES as readonly string[]).includes(slug)) throw new Error(`неизвестная тема: ${slug}`);
}
for (const slug of Object.values(POST_KIND_BY_LABEL)) {
  if (!(POST_KINDS as readonly string[]).includes(slug)) throw new Error(`неизвестный тип поста: ${slug}`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
