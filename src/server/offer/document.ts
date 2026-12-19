/**
 * Публичная оферта: утверждённый текст лежит в content/offer одним markdown
 * на аудиторию и язык, рядом с исходным PDF. Здесь — только разбор этого
 * файла в разделы с якорями; чистые функции, тестируемы без файловой системы.
 */

/** Редакция оферты. Сменилась — согласие запрашивается заново. */
export const OFFER_VERSION = "2026-12-20";

/** Кому адресована оферта: физлицам или компаниям. */
export const OFFER_AUDIENCES = ["users", "companies"] as const;
export type OfferAudience = (typeof OFFER_AUDIENCES)[number];

/** Языки оферты. Узбекский и русский — по локали сайта, английский — по ссылке. */
export const OFFER_LANGS = ["uz", "ru", "en"] as const;
export type OfferLang = (typeof OFFER_LANGS)[number];

export function isAudience(value: unknown): value is OfferAudience {
  return (OFFER_AUDIENCES as readonly unknown[]).includes(value);
}

export function isOfferLang(value: unknown): value is OfferLang {
  return (OFFER_LANGS as readonly unknown[]).includes(value);
}

export type OfferBlock = { kind: "text"; text: string } | { kind: "list"; items: string[] };

export interface OfferSection {
  /** Якорь раздела: номер из заголовка, «3. Аккаунт» → «p3». */
  id: string;
  title: string;
  blocks: OfferBlock[];
}

export interface OfferDocument {
  title: string;
  /** Строки шапки до первого раздела: подзаголовок, редакция, город. */
  lead: string[];
  sections: OfferSection[];
}

/** Якорь раздела. Номер из заголовка устойчивее транслита названия. */
export function sectionId(title: string, index: number): string {
  const number = title.match(/^(\d+)\./)?.[1];
  return `p${number ?? index + 1}`;
}

/**
 * Разбор markdown оферты. Поддерживаем ровно то, что есть в файлах:
 * «# заголовок», «## раздел», «- пункт списка» и абзацы.
 */
export function parseOffer(markdown: string): OfferDocument {
  const doc: OfferDocument = { title: "", lead: [], sections: [] };
  let section: OfferSection | null = null;

  for (const raw of markdown.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("# ")) {
      doc.title = line.slice(2).trim();
      continue;
    }
    if (line.startsWith("## ")) {
      const title = line.slice(3).trim();
      section = { id: sectionId(title, doc.sections.length), title, blocks: [] };
      doc.sections.push(section);
      continue;
    }
    if (!section) {
      doc.lead.push(line);
      continue;
    }
    if (line.startsWith("- ")) {
      const item = line.slice(2).trim();
      const last = section.blocks[section.blocks.length - 1];
      if (last?.kind === "list") last.items.push(item);
      else section.blocks.push({ kind: "list", items: [item] });
      continue;
    }
    section.blocks.push({ kind: "text", text: line });
  }

  return doc;
}

/** Путь к PDF утверждённой редакции: файлы лежат в public, отдаются как есть. */
export function offerPdfPath(audience: OfferAudience, lang: OfferLang): string {
  return `/offer/${audience}.${lang}.pdf`;
}
