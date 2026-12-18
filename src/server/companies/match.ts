/**
 * Поиск компании в тексте жалобы и по запросу пользователя.
 * Чистые функции над каталогом — без БД, покрыты тестами.
 */

export interface CatalogCompany {
  id: string;
  slug: string;
  name: string;
  category: string;
  aliases: string[];
}

export interface CatalogTopic {
  id: number;
  slug: string;
  nameUz: string;
  nameRu: string;
  category: string | null;
}

export interface Catalog {
  companies: CatalogCompany[];
  topics: CatalogTopic[];
}

export interface CompanyMatch {
  company: CatalogCompany;
  alias: string;
  score: number;
}

/** Нижний регистр, единый апостроф, ё → е, схлопнутые пробелы. */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[ʻʼ’‘`´]/g, "'")
    .replace(/ё/g, "е")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Окончания, после которых алиас всё ещё считается названием компании:
 * узбекские аффиксы (tbcdan, kapitalbankka, clickning) и русские падежи (Клике, Капиталбанком).
 * Список явный, чтобы «кликнул» не совпадал с «Клик».
 */
const CASE_ENDINGS =
  "(?:'?(?:dan|ga|ka|qa|da|ni|ning|dagi|lar|larga|lardan|larda)|а|я|е|у|ю|ом|ем|ой|ы|и|ах|ам|ами)";

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Находит упоминания компаний по алиасам (целым словом).
 * Узбекские окончания допускаются: «tbcdan», «kapitalbankka» тоже совпадают.
 * Если алиасы пересекаются («Uzum» ⊂ «Uzum Bank»), побеждает длинный.
 */
export function findCompanyMentions(text: string, catalog: Catalog): CompanyMatch[] {
  const haystack = normalize(text);
  const best = new Map<string, CompanyMatch>();

  for (const company of catalog.companies) {
    for (const alias of company.aliases) {
      const needle = normalize(alias);
      if (needle.length < 2) continue;
      // Слева — граница слова; справа — граница или падежное окончание (uz/ru).
      const re = new RegExp(
        `(?<![\\p{L}\\p{N}])${escapeRegExp(needle)}(?:-?${CASE_ENDINGS})?(?![\\p{L}\\p{N}])`,
        "u",
      );
      if (!re.test(haystack)) continue;
      const score = needle.length;
      const current = best.get(company.id);
      if (!current || current.score < score) {
        best.set(company.id, { company, alias, score });
      }
    }
  }

  const matches = [...best.values()].sort((a, b) => b.score - a.score);
  // Убираем компании, чей алиас целиком входит в более длинный найденный алиас другой компании.
  return matches.filter(
    (m) =>
      !matches.some(
        (other) =>
          other !== m &&
          other.score > m.score &&
          normalize(other.alias).includes(normalize(m.alias)),
      ),
  );
}

/** Поиск по названию для кнопки «Изменить компанию». */
export function searchCompanies(
  query: string,
  catalog: Catalog,
  limit = 8,
): CatalogCompany[] {
  const q = normalize(query);
  if (q.length < 2) return [];

  const scored: { company: CatalogCompany; score: number }[] = [];
  for (const company of catalog.companies) {
    let score = 0;
    for (const alias of [company.name, ...company.aliases]) {
      const a = normalize(alias);
      if (a === q) score = Math.max(score, 100);
      else if (a.startsWith(q)) score = Math.max(score, 60);
      else if (a.split(/[\s-]/).some((word) => word.startsWith(q))) score = Math.max(score, 40);
      else if (a.includes(q)) score = Math.max(score, 20);
    }
    if (score > 0) scored.push({ company, score });
  }
  return scored
    .sort((a, b) => b.score - a.score || a.company.name.localeCompare(b.company.name))
    .slice(0, limit)
    .map((s) => s.company);
}
