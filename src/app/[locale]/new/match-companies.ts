import { allowedDistance, levenshtein, phoneticKey } from "@/lib/phonetic";

export interface CompanyOption {
  slug: string;
  name: string;
  /** Варианты написания из company_aliases: «Хамкор», «Xamkorbank», «ТиБиСи». */
  aliases?: string[];
}

/**
 * Поиск по названию и алиасам — тот же нормализатор, что у бота и у голоса
 * (`@/lib/phonetic`): кириллица сводится к латинице, похожие буквы склеиваются.
 * Поэтому «хамкор» находит Hamkorbank, а «тибиси» — TBC Bank.
 *
 * Порядок: точное совпадение → начало → вхождение → опечатка в пределах
 * allowedDistance. Совпадение по алиасу слабее такого же по названию,
 * чтобы «Узум» не обходил компанию, которая так и называется.
 */
export function matchCompanies(query: string, companies: CompanyOption[]): CompanyOption[] {
  const raw = query.trim().toLowerCase();
  if (raw.length < 2) return [];
  const q = phoneticKey(raw);
  if (!q) return [];

  const scoreOne = (value: string): number => {
    const key = phoneticKey(value);
    if (!key) return 0;
    if (key === q) return 100;
    if (key.startsWith(q)) return 60;
    if (key.includes(q)) return 20;
    // Опечатка. Первая буква должна совпадать, иначе «нацбанк» (nasbank)
    // дотягивается до «ТБС Банк» (tbsbank) — расстояние 2, а смысла ноль.
    const max = allowedDistance(q);
    if (max === 0 || key[0] !== q[0]) return 0;
    return levenshtein(key, q, max) <= max ? 10 : 0;
  };

  const scored: { company: CompanyOption; score: number }[] = [];
  for (const company of companies) {
    let score = scoreOne(company.name);
    for (const alias of company.aliases ?? []) {
      // −5: при равном качестве название компании важнее её варианта написания.
      score = Math.max(score, Math.max(0, scoreOne(alias) - 5));
    }
    if (score > 0) scored.push({ company, score });
  }
  return scored
    .sort((a, b) => b.score - a.score || a.company.name.localeCompare(b.company.name))
    .slice(0, 6)
    .map((s) => s.company);
}
