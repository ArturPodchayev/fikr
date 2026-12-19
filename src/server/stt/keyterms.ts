import { KOTIB_MAX_KEYTERMS } from "./kotib";

/** Платёжные системы и кошельки: в речи звучат часто, в справочнике компаний есть не все. */
export const ALWAYS_KEYTERMS = ["Click", "Payme", "Humo", "Uzcard"];

/**
 * Подсказки распознавателю: названия компаний из справочника, банки первыми
 * (их в жалобах больше всего), плюс платёжные системы. Чистая функция.
 */
export function sttKeyterms(
  companies: { name: string; category: string }[],
  limit = KOTIB_MAX_KEYTERMS,
): string[] {
  const banks = companies.filter((c) => c.category === "bank").map((c) => c.name);
  const rest = companies.filter((c) => c.category !== "bank").map((c) => c.name);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const name of [...ALWAYS_KEYTERMS, ...banks, ...rest]) {
    const key = name.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(name.trim());
    if (out.length === limit) break;
  }
  return out;
}
