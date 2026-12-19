/**
 * Пост-обработка транскрипта: распознаватель пишет «хамкор банк», «ти би си»,
 * «капитал банке» — мы приводим это к каноническому названию компании и
 * подсказываем саму компанию (в черновик бота и в форму на сайте).
 *
 * Общая для бота и сайта, чистые функции над справочником.
 * Неоднозначные совпадения не трогаем: лучше оставить как расслышали.
 */

import { isBankWord, spokenAliasesFor } from "@/server/companies/spoken";

export interface VoiceAlias {
  slug: string;
  /** Каноническое название компании — им заменяем найденное. */
  canonical: string;
  alias: string;
  key: string;
  /** Обычное слово («Капитал», «Турон»): засчитываем только рядом со словом «банк». */
  weak: boolean;
}

export type VoiceIndex = VoiceAlias[];

export interface VoiceCompany {
  slug: string;
  name: string;
  category: string;
  aliases: string[];
}

const CYRILLIC_TO_LATIN: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", ғ: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z",
  и: "i", й: "y", к: "k", қ: "k", л: "l", м: "m", н: "n", о: "o", ў: "u", п: "p",
  р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ҳ: "h", ц: "ts", ч: "ch", ш: "sh",
  щ: "sh", ъ: "", ы: "i", ь: "", э: "e", ю: "yu", я: "ya",
};

/**
 * Звуковой ключ: кириллица и латиница сводятся к одному алфавиту, похожие
 * буквы склеиваются (x/h, q/k, c/k, w/v), двойные схлопываются.
 * «Хамкор», «Hamkor», «Xamkor» → один и тот же ключ.
 */
export function phoneticKey(text: string): string {
  let out = text.toLowerCase().replace(/[ʻʼ’‘`´']/g, "");
  out = [...out].map((ch) => CYRILLIC_TO_LATIN[ch] ?? ch).join("");
  out = out
    .replace(/x/g, "h")
    .replace(/q/g, "k")
    .replace(/c/g, "k")
    .replace(/w/g, "v")
    .replace(/ts/g, "s")
    .replace(/[^a-z0-9]/g, "")
    .replace(/(.)\1+/g, "$1");
  return out;
}

export function levenshtein(a: string, b: string, max = 3): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(row[j - 1]! + 1, prev[j]! + 1, prev[j - 1]! + cost);
      best = Math.min(best, row[j]!);
    }
    if (best > max) return max + 1;
    prev = row;
  }
  return prev[b.length]!;
}

/**
 * Допустимое расхождение: короткие (СКБ, НБУ, ТБС) — только точно,
 * 5–6 букв — одна ошибка, от 7 букв — две. Иначе «деньги» становятся
 * «Tenge Bank», а «капитан» — «Kapitalbank».
 */
export function allowedDistance(key: string): number {
  if (key.length < 5) return 0;
  return key.length < 7 ? 1 : 2;
}

/** Справочник + словарь произношений → плоский список вариантов для поиска. */
export function buildVoiceIndex(companies: VoiceCompany[]): VoiceIndex {
  const index: VoiceIndex = [];
  const seen = new Set<string>();

  for (const company of companies) {
    const spoken = spokenAliasesFor(company);
    const entries: [string, boolean][] = [
      ...[company.name, ...company.aliases, ...spoken.strong].map(
        (alias) => [alias, false] as [string, boolean],
      ),
      ...spoken.weak.map((alias) => [alias, true] as [string, boolean]),
    ];
    for (const [alias, weak] of entries) {
      const key = phoneticKey(alias);
      if (key.length < 3) continue;
      const dedupe = `${company.slug}:${key}:${weak ? "w" : "s"}`;
      if (seen.has(dedupe)) continue;
      seen.add(dedupe);
      index.push({ slug: company.slug, canonical: company.name, alias, key, weak });
    }
  }
  return index;
}

interface Token {
  text: string;
  start: number;
  end: number;
}

function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  const re = /[\p{L}\p{N}'ʻʼ’]+/gu;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) tokens.push({ text: m[0], start: m.index, end: m.index + m[0].length });
  return tokens;
}

export interface TranscriptFix {
  /** Текст с каноническими названиями компаний. */
  text: string;
  /** Компания, если нашлась однозначно: её подставляем в черновик и форму. */
  companySlug: string | null;
  replacements: { from: string; to: string }[];
}

interface SpanMatch {
  from: number;
  to: number;
  alias: VoiceAlias;
  distance: number;
}

/** Лучшее совпадение для куска текста; null — не нашли или нашли неоднозначно. */
function matchSpan(key: string, index: VoiceIndex, bankNear: boolean, exactOnly: boolean): VoiceAlias | null {
  if (key.length < 3) return null;
  let best: { distance: number; aliases: VoiceAlias[] } | null = null;

  for (const alias of index) {
    if (alias.weak && !bankNear) continue;
    // Слабые варианты — обычные слова: сверяем точно, иначе «деньги» станут «Tenge».
    const limit =
      exactOnly || alias.weak ? 0 : Math.min(allowedDistance(alias.key), allowedDistance(key));
    const distance = limit === 0 ? (alias.key === key ? 0 : 1) : levenshtein(alias.key, key, limit);
    if (distance > limit) continue;
    if (!best || distance < best.distance) best = { distance, aliases: [alias] };
    else if (distance === best.distance) best.aliases.push(alias);
  }
  if (!best) return null;

  const slugs = new Set(best.aliases.map((a) => a.slug));
  // Две разные компании с одинаковой близостью — молчим, пусть человек поправит сам.
  if (slugs.size > 1) return null;
  // Из вариантов одной компании берём самый длинный — он точнее.
  return best.aliases.sort((a, b) => b.key.length - a.key.length)[0]!;
}

/**
 * Находит названия компаний в транскрипте и заменяет на канонические.
 * Слова длиной до 5 букв сверяются точно, длиннее — с опечатками (Левенштейн).
 */
export function fixTranscript(text: string, index: VoiceIndex): TranscriptFix {
  const tokens = tokenize(text);
  const used = new Array<boolean>(tokens.length).fill(false);
  const matches: SpanMatch[] = [];

  // Сначала точные совпадения, потом похожие: иначе «Хамкорбанк не» слиплось бы
  // в одно имя с двумя «опечатками». Длинные куски важнее: «ти би си» бьёт «си».
  for (const exactOnly of [true, false]) {
    for (const size of [3, 2, 1]) {
      for (let i = 0; i + size <= tokens.length; i += 1) {
        if (used.slice(i, i + size).some(Boolean)) continue;
        const span = tokens.slice(i, i + size);
        if (span.every((t) => isBankWord(t.text))) continue;
        const key = phoneticKey(span.map((t) => t.text).join(""));
        const neighbours = [tokens[i - 2], tokens[i - 1], tokens[i + size], tokens[i + size + 1]];
        const bankNear = neighbours.some((t) => t && isBankWord(t.text));
        const alias = matchSpan(key, index, bankNear, exactOnly);
        if (!alias) continue;

        // Слово «банк» сразу за названием забираем в замену: «капитал банке» → «Kapitalbank».
        let to = i + size - 1;
        const next = tokens[to + 1];
        if (next && isBankWord(next.text) && phoneticKey(alias.canonical).includes("bank")) to += 1;
        for (let j = i; j <= to; j += 1) used[j] = true;
        matches.push({ from: i, to, alias, distance: 0 });
      }
    }
  }

  if (!matches.length) return { text, companySlug: null, replacements: [] };

  matches.sort((a, b) => a.from - b.from);
  let out = "";
  let cursor = 0;
  const replacements: { from: string; to: string }[] = [];
  for (const match of matches) {
    const start = tokens[match.from]!.start;
    const end = tokens[match.to]!.end;
    const original = text.slice(start, end);
    out += text.slice(cursor, start);
    if (original.toLowerCase() === match.alias.canonical.toLowerCase()) {
      out += original;
    } else {
      out += match.alias.canonical;
      replacements.push({ from: original, to: match.alias.canonical });
    }
    cursor = end;
  }
  out += text.slice(cursor);

  // Компанию подставляем, только если названа ровно одна: иначе выбирает человек.
  const slugs = new Set(matches.map((m) => m.alias.slug));
  const companySlug = slugs.size === 1 ? [...slugs][0]! : null;

  return { text: out, companySlug, replacements };
}
