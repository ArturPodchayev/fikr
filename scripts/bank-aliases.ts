/**
 * Банки из data/fikr_companies_uz.json → slug на сайте и алиасы для классификатора.
 * Ключ — `id` из файла. Если банк уже был в seed, slug берём существующий,
 * чтобы не плодить дубли. TBC Bank сюда не входит — импорт его не трогает.
 */
export const BANK_MAP: Record<string, { slug: string; aliases: string[] }> = {
  "нбу-(узнацбанк)": {
    slug: "nbu",
    aliases: ["NBU", "НБУ", "Узнацбанк", "Uznatsbank", "Нацбанк", "Национальный банк", "Milliy bank", "Milliy banki", "O'zmilliybank", "Ozmilliybank", "Узмиллийбанк"],
  },
  "xalq-banki": { slug: "xalq-banki", aliases: ["Xalq banki", "Xalq bank", "Халк банки", "Халк банк", "Народный банк"] },
  asakabank: { slug: "asakabank", aliases: ["Asakabank", "Asaka bank", "Асакабанк", "Асака банк"] },
  "sqb-(узпромстройбанк)": {
    slug: "sqb",
    aliases: ["SQB", "СКБ", "Узпромстройбанк", "Uzpromstroybank", "Промстройбанк", "O'zsanoatqurilishbank", "Sanoatqurilishbank"],
  },
  agrobank: { slug: "agrobank", aliases: ["Agrobank", "Agro bank", "Агробанк", "Агро банк"] },
  "brb-(банк-развития-бизнеса)": {
    slug: "brb",
    aliases: ["BRB", "БРБ", "Банк развития бизнеса", "Biznesni rivojlantirish banki", "Business Development Bank"],
  },
  turonbank: { slug: "turonbank", aliases: ["Turonbank", "Turon bank", "Туронбанк", "Турон банк"] },
  mikrokreditbank: { slug: "mikrokreditbank", aliases: ["Mikrokreditbank", "Mikrokredit bank", "Микрокредитбанк", "Микрокредит банк"] },
  aloqabank: { slug: "aloqabank", aliases: ["Aloqabank", "Aloqa bank", "Алокабанк", "Алока банк"] },
  "avo-bank": { slug: "avo-bank", aliases: ["AVO bank", "Avobank", "АВО банк", "Аво банк"] },
  "abb-davr-bank": { slug: "davr-bank", aliases: ["ABB Davr Bank", "Davr Bank", "Davrbank", "Давр банк", "Даврбанк"] },
  "madad-invest-bank": { slug: "madad-invest-bank", aliases: ["Madad Invest Bank", "Madad Invest", "Madad bank", "Мадад Инвест Банк", "Мадад банк"] },
  "orient-finans-bank-(ofb)": {
    slug: "orient-finans",
    aliases: ["Orient Finans", "Orient Finans Bank", "Orient Finance", "OFB", "ОФБ", "Ориент Финанс"],
  },
  octobank: { slug: "octobank", aliases: ["Octobank", "Octo bank", "Октобанк", "Ravnaq bank", "Равнак банк"] },
  "poytaxt-bank": { slug: "poytaxt-bank", aliases: ["Poytaxt Bank", "Poytaxt bank", "Пойтахт банк"] },
  "tayanch-bank": { slug: "tayanch-bank", aliases: ["Tayanch Bank", "Tayanch bank", "Таянч банк", "Таянч"] },
  infinbank: { slug: "infinbank", aliases: ["InfinBank", "Infin bank", "Инфинбанк", "Инфин банк", "Invest Finance Bank"] },
  "ipak-yo‘li-bank": {
    slug: "ipak-yoli",
    aliases: ["Ipak Yo'li Bank", "Ipak Yo'li", "Ipak Yuli", "Ipak Yoli", "Ипак Йули", "Ипак Йўли", "Ипак Йули банк"],
  },
  "universal-bank": { slug: "universal-bank", aliases: ["Universal Bank", "Universalbank", "Универсал банк", "Юниверсал банк"] },
  "apex-bank": { slug: "apex-bank", aliases: ["APEX Bank", "Apex bank", "Апекс банк"] },
  "asia-alliance-bank": {
    slug: "asia-alliance",
    aliases: ["Asia Alliance Bank", "Asia Alliance", "AAB", "Азия Альянс", "Азия Альянс Банк"],
  },
  trustbank: { slug: "trustbank", aliases: ["Trustbank", "Trastbank", "Trast bank", "Трастбанк", "Траст банк"] },
  kapitalbank: { slug: "kapitalbank", aliases: ["Kapitalbank", "Kapital bank", "Капиталбанк", "Капитал банк"] },
  "open-bank": { slug: "open-bank", aliases: ["Open Bank", "Openbank", "Опен банк", "Smart Bank", "Смарт банк"] },
  "garant-bank": { slug: "garant-bank", aliases: ["Garant Bank", "Garantbank", "Гарант банк"] },
  hamkorbank: { slug: "hamkorbank", aliases: ["Hamkorbank", "Hamkor bank", "Хамкорбанк", "Хамкор банк"] },
  anorbank: { slug: "anorbank", aliases: ["Anorbank", "Anor bank", "Анорбанк", "Анор банк"] },
  "uzum-bank": { slug: "uzum-bank", aliases: ["Uzum Bank", "Узум банк", "Узум Банк"] },
  "hayot-bank": { slug: "hayot-bank", aliases: ["Hayot Bank", "Hayot bank", "Хаёт банк", "Хайот банк"] },
  "kdb-bank-uzbekistan": { slug: "kdb-bank", aliases: ["KDB Bank Uzbekistan", "KDB Bank", "KDB", "КДБ", "КДБ банк"] },
  "ziraat-bank-uzbekistan": { slug: "ziraat-bank", aliases: ["Ziraat Bank Uzbekistan", "Ziraat Bank", "Ziraat", "Зираат", "Зираат банк"] },
  "soderot-bank": { slug: "saderat-bank", aliases: ["Soderot Bank", "Saderat Bank", "Saderat", "Садерат", "Содерот", "Садерат банк"] },
  "tenge-bank": { slug: "tenge-bank", aliases: ["Tenge Bank", "Tengebank", "Тенге банк"] },
  "ipoteka-bank": {
    slug: "ipoteka-bank",
    aliases: ["Ipoteka Bank", "Ipoteka-bank", "Ипотека банк", "Ипотека-банк", "Ипотекабанк", "OTP Bank", "ОТП банк"],
  },
};

/** Флаги из файла («госдоля; системно значимый») → ключи бейджей. */
export const FLAG_KEYS: Record<string, string> = {
  "госдоля": "state",
  "системно значимый": "systemic",
  "цифровой банк": "digital",
  "иностранный капитал": "foreign",
  "исламский банкинг": "islamic",
};

export function parseFlags(raw: string | null | undefined): string[] {
  return (raw ?? "")
    .split(";")
    .map((f) => f.trim().toLowerCase())
    .filter(Boolean)
    .map((f) => {
      const key = FLAG_KEYS[f];
      if (!key) throw new Error(`неизвестный флаг «${f}»`);
      return key;
    });
}

/** Юрназвание без формы: «АКБ «Hamkorbank»» → «Hamkorbank». */
export function legalCore(legalName: string): string | null {
  const m = legalName.match(/«(.+)»/);
  return m ? m[1]!.replace(/[«»]/g, "").trim() : null;
}
