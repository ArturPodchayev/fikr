import { spokenAliasesFor } from "@/server/companies/spoken";
import { KOTIB_MAX_KEYTERMS } from "./kotib";
import { phoneticKey } from "./transcript";

/** Платёжные системы и кошельки: в речи звучат часто, в справочнике компаний есть не все. */
export const ALWAYS_KEYTERMS = ["Click", "Payme", "Humo", "Uzcard"];

export interface KeytermCompany {
  slug: string;
  name: string;
  category: string;
}

/** Сколько вариантов произношения даём распознавателю сверх канонического имени. */
const VARIANTS_PER_COMPANY = 2;
/** Варианты — только самым частым компаниям: подсказок всего 50. */
const COMPANIES_WITH_VARIANTS = 10;

/**
 * Варианты для одной компании: каноническое имя и один-два самых частых
 * способа его произнести (кириллица и короткая форма). Фонетические дубли
 * канонического имени не шлём — подсказки лимитированы.
 */
export function keytermsForCompany(company: KeytermCompany): string[] {
  const out = [company.name.trim()];
  const seen = new Set([phoneticKey(company.name)]);
  const spoken = spokenAliasesFor(company);
  // Сильные варианты вперёд, но и слабые («Капитал») распознавателю полезны:
  // здесь они только подсказка, как писать, а не правило замены.
  const variants = [...spoken.strong, ...spoken.weak].sort((a, b) => {
    const cyr = (v: string) => (/[Ѐ-ӿ]/.test(v) ? 0 : 1);
    return cyr(a) - cyr(b) || a.length - b.length;
  });
  for (const variant of variants) {
    if (out.length > VARIANTS_PER_COMPANY) break;
    const key = phoneticKey(variant);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(variant.trim());
  }
  return out;
}

/**
 * Подсказки распознавателю: банки первыми (их в отзывах больше всего),
 * внутри — по числу отзывов, затем остальные категории. Чистая функция:
 * популярность передаётся явно.
 */
export function sttKeyterms(
  companies: KeytermCompany[],
  opts: { limit?: number; popularity?: Map<string, number> } = {},
): string[] {
  const limit = opts.limit ?? KOTIB_MAX_KEYTERMS;
  const weight = (c: KeytermCompany) => opts.popularity?.get(c.slug) ?? 0;
  const ordered = [...companies].sort((a, b) => {
    const bank = (c: KeytermCompany) => (c.category === "bank" ? 0 : 1);
    return bank(a) - bank(b) || weight(b) - weight(a) || a.name.localeCompare(b.name);
  });

  const seen = new Set<string>();
  const out: string[] = [];
  const push = (term: string) => {
    const key = term.trim().toLowerCase();
    if (!key || seen.has(key) || out.length >= limit) return;
    seen.add(key);
    out.push(term.trim());
  };

  for (const term of ALWAYS_KEYTERMS) push(term);
  // Самым частым — имя и варианты произношения, остальным — только имя:
  // так подсказки достаются тем, о ком чаще всего пишут.
  for (const company of ordered.slice(0, COMPANIES_WITH_VARIANTS)) {
    for (const term of keytermsForCompany(company)) push(term);
  }
  for (const company of ordered.slice(COMPANIES_WITH_VARIANTS)) push(company.name);
  return out.slice(0, limit);
}
