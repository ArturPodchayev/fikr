/**
 * Как названия компаний звучат в речи и как их пишет распознаватель.
 *
 * Два вида вариантов:
 *  - strong — однозначные («Хамкор», «ТиБиСи», «Нацбанк»): их кладём в
 *    справочник (`company_aliases`), они помогают и тексту, и голосу;
 *  - weak — обычные слова («Капитал», «Ипотека», «Агро», «Турон»): они
 *    засчитываются только рядом со словом «банк», иначе «хочу ипотеку» и
 *    «начальный капитал» превратились бы в названия банков.
 *
 * Чистый модуль без БД: им пользуются и скрипт заливки алиасов, и
 * пост-обработка транскрипта.
 */

export interface SpokenAliases {
  strong: string[];
  weak: string[];
}

/** Явный словарь: как люди реально произносят, плюс частые написания Kotib. */
export const SPOKEN_ALIASES: Record<string, SpokenAliases> = {
  hamkorbank: { strong: ["Хамкор", "Хамкорбанк", "Hamkor", "Xamkor", "Xamkorbank"], weak: [] },
  kapitalbank: { strong: ["Капиталбанк", "Kapitalbank"], weak: ["Капитал", "Kapital"] },
  "uzum-bank": { strong: ["Узумбанк", "Uzumbank"], weak: ["Узум", "Uzum"] },
  "tbc-bank": { strong: ["ТБС", "ТиБиСи", "Ти-би-си", "TBS", "Тибиси"], weak: [] },
  anorbank: { strong: ["Анорбанк", "Anorbank"], weak: ["Анор", "Anor"] },
  "ipoteka-bank": { strong: ["Ипотекабанк", "OTP", "ОТП", "ОТП банк"], weak: ["Ипотека", "Ipoteka"] },
  agrobank: { strong: ["Агробанк", "Agrobank"], weak: ["Агро", "Agro"] },
  asakabank: { strong: ["Асакабанк", "Asakabank"], weak: ["Асака", "Asaka"] },
  "xalq-banki": {
    strong: ["Халқ банки", "Халк банки", "Народный банк", "Xalq banki"],
    weak: ["Халк", "Халқ", "Xalq"],
  },
  nbu: { strong: ["НБУ", "NBU", "Нацбанк", "Миллий банк", "Milliy bank"], weak: ["Миллий", "Milliy"] },
  sqb: {
    strong: ["СКБ", "SQB", "Узпромстройбанк", "Саноат қурилиш банк", "Sanoatqurilishbank"],
    weak: ["Саноат", "Sanoat"],
  },
  aloqabank: { strong: ["Алокабанк", "Алоқабанк", "Aloqabank"], weak: ["Алока", "Алоқа", "Aloqa"] },
  "davr-bank": { strong: ["Даврбанк", "Davrbank"], weak: ["Давр", "Davr"] },
  infinbank: { strong: ["Инфин", "Инфинбанк", "Infin", "Infinbank"], weak: [] },
  "orient-finans": { strong: ["Ориент Финанс", "Orient Finans", "Ориентбанк"], weak: ["Ориент", "Orient"] },
  trustbank: { strong: ["Трастбанк", "Trastbank"], weak: ["Траст", "Trast"] },
  "ipak-yoli": {
    strong: ["Ипак йули", "Ипак йўли", "Ipak yuli", "Ipak yoli", "Ипакйули"],
    weak: [],
  },
  turonbank: { strong: ["Туронбанк", "Turonbank"], weak: ["Турон", "Turon"] },
  mikrokreditbank: { strong: ["Микрокредитбанк", "МКБ", "MKB", "Mikrokreditbank"], weak: ["Микрокредит", "Mikrokredit"] },
  "hayot-bank": { strong: ["Хаётбанк", "Hayotbank"], weak: ["Хаёт", "Хайот", "Hayot"] },
  "poytaxt-bank": { strong: ["Пойтахтбанк", "Poytaxtbank"], weak: ["Пойтахт", "Poytaxt"] },
  "garant-bank": { strong: ["Гарантбанк", "Garantbank"], weak: ["Гарант", "Garant"] },
  "tenge-bank": { strong: ["Тенгебанк", "Tengebank"], weak: ["Тенге", "Tenge"] },
  "universal-bank": { strong: ["Универсалбанк", "Universalbank"], weak: ["Универсал", "Universal"] },
  click: { strong: ["Клик", "Klik", "Click"], weak: [] },
  payme: { strong: ["Пейми", "Пэйми", "Payme", "Пейме"], weak: [] },
  imanpay: { strong: ["Иманпэй", "Иманпей", "Иман пэй", "Иман пей", "Imanpay", "Iman pay", "Imon pay", "Имонпей"], weak: [] },
  "iman-invest": { strong: ["Иман инвест", "Иманинвест", "Imaninvest", "Iman invest", "Imon invest", "Имон инвест"], weak: [] },
  humo: { strong: ["Хумо", "Humo"], weak: [] },
  uzcard: { strong: ["Узкард", "Uzcard", "Uz card", "Узкарта"], weak: [] },
};

/** Слово «банк» в любом языке и падеже — по нему засчитываем weak-варианты. */
const BANK_WORDS = ["банк", "bank", "банки", "banki", "банкда", "bankda"];

export function isBankWord(token: string): boolean {
  const key = token.replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
  return BANK_WORDS.some((w) => key.startsWith(w)) || key.startsWith("банк") || key.startsWith("bank");
}

const LATIN_TO_CYRILLIC: [RegExp, string][] = [
  [/o'/g, "у"],
  [/g'/g, "г"],
  [/sh/g, "ш"],
  [/ch/g, "ч"],
  [/yo/g, "ё"],
  [/yu/g, "ю"],
  [/ya/g, "я"],
  [/ts/g, "ц"],
  [/x/g, "х"],
  [/q/g, "к"],
  [/h/g, "х"],
  [/j/g, "ж"],
  [/c/g, "к"],
  [/w/g, "в"],
  [/a/g, "а"],
  [/b/g, "б"],
  [/d/g, "д"],
  [/e/g, "е"],
  [/f/g, "ф"],
  [/g/g, "г"],
  [/i/g, "и"],
  [/k/g, "к"],
  [/l/g, "л"],
  [/m/g, "м"],
  [/n/g, "н"],
  [/o/g, "о"],
  [/p/g, "п"],
  [/r/g, "р"],
  [/s/g, "с"],
  [/t/g, "т"],
  [/u/g, "у"],
  [/v/g, "в"],
  [/y/g, "й"],
  [/z/g, "з"],
];

/** Латиница → кириллица: так название звучит, когда Kotib пишет по-русски. */
export function toCyrillic(name: string): string {
  let out = name.toLowerCase().replace(/[ʻʼ’‘`´]/g, "'");
  for (const [re, ch] of LATIN_TO_CYRILLIC) out = out.replace(re, ch);
  return out.replace(/[^\p{L}\p{N}\s-]/gu, "").replace(/\s+/g, " ").trim();
}

/** Есть ли в названии кириллица: тогда транслитерировать нечего. */
function hasCyrillic(name: string): boolean {
  return /[Ѐ-ӿ]/.test(name);
}

/**
 * Аббревиатуры (TBC, SQB, OFB) по буквам не транслитерируем: вышло бы «тбк»,
 * а произносят их «тибиси», «эскабэ» — такие варианты есть в ручном словаре.
 */
function isAbbreviation(name: string): boolean {
  const core = name.replace(/[^\p{L}\p{N}]/gu, "");
  return core.length <= 4 || core === core.toUpperCase();
}

/** Имя без слова «bank»: «Hamkorbank» → «Hamkor», «Tenge Bank» → «Tenge». */
export function withoutBankWord(name: string): string | null {
  const short = name
    .replace(/\(.*?\)/g, " ")
    .replace(/\b(bank|banki|banк|банк|банки|bankingroup)\b/gi, " ")
    .replace(/(bank|банк)$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!short || short.length < 3 || short.toLowerCase() === name.toLowerCase()) return null;
  return short;
}

/**
 * Варианты произношения компании: явные из словаря (strong — идут и в
 * справочник) плюс сгенерированные (weak — только для разбора голоса):
 * короткое имя без «bank» и кириллица названия. «Гарант», «Универсал»,
 * «беелине» сами по себе ничего не значат, поэтому они weak.
 */
export function spokenAliasesFor(company: { slug: string; name: string; category: string }): SpokenAliases {
  const explicit = SPOKEN_ALIASES[company.slug] ?? { strong: [], weak: [] };
  const strong = new Set(explicit.strong);
  const weak = new Set(explicit.weak);

  // Автоматическая транслитерация — только для голоса (weak): в справочник
  // такие «беелине» и «апех банк» не нужны, а при поиске по звучанию
  // кириллица и латиница и так сводятся к одному ключу.
  if (!hasCyrillic(company.name) && !isAbbreviation(company.name)) {
    const cyr = toCyrillic(company.name);
    if (cyr && cyr !== company.name.toLowerCase()) weak.add(cyr);
  }

  // Короткое имя — только у банков: у остальных «bank» в названии не бывает.
  if (company.category === "bank") {
    const short = withoutBankWord(company.name);
    if (short) {
      weak.add(short);
      if (!hasCyrillic(short) && !isAbbreviation(short)) {
        const cyr = toCyrillic(short);
        if (cyr) weak.add(cyr);
      }
    }
  }

  // Один и тот же вариант не может быть и сильным, и слабым.
  for (const value of strong) weak.delete(value);
  return { strong: [...strong], weak: [...weak] };
}
