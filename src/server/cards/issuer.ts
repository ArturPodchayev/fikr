import { CARD_SYSTEMS, type CardSystem } from "@/server/cabinet/market-metrics";

/**
 * Отзыв про карту. Карта — это пара «платёжная система + банк-эмитент»:
 * «Humo от TBC». Решает проблему банк, выпустивший карту, поэтому отзыв
 * ложится на банк (его очередь, его рейтинг), а система карты хранится в
 * products: строка продукта банка с именем системы (humo, uzcard, visa).
 * Кабинет системы видит все такие отзывы с разбивкой по банкам.
 *
 * Чистые функции: бот и сайт решают одинаково.
 */

export function isCardSystem(slug: string | null | undefined): slug is CardSystem {
  return Boolean(slug) && (CARD_SYSTEMS as readonly string[]).includes(slug!);
}

/** Как систему пишут в отзывах: латиница, кириллица, типичные опечатки. */
const MENTIONS: Record<CardSystem, string[]> = {
  humo: ["humo", "хумо", "xumo"],
  uzcard: ["uzcard", "uz card", "узкард", "узкарт", "uzkard"],
  visa: ["visa", "виза", "визу", "визой", "визе"],
};

/** Какая система упомянута в тексте; несколько или ни одной — null. */
export function cardSystemInText(text: string): CardSystem | null {
  // \b в JS не понимает кириллицу: сводим текст к словам через пробел.
  const padded = ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  const found = CARD_SYSTEMS.filter((system) => MENTIONS[system].some((word) => padded.includes(` ${word} `)));
  return found.length === 1 ? found[0] : null;
}

/** Банки, которые чаще всего выпускают карты: первыми в выборе эмитента. */
export const POPULAR_ISSUERS = [
  "tbc-bank",
  "uzum-bank",
  "kapitalbank",
  "ipak-yoli",
  "hamkorbank",
  "anorbank",
  "xalq-banki",
  "nbu",
] as const;

export interface CatalogCompany {
  slug: string;
  name: string;
  category: string;
}

/** Банки каталога: популярные эмитенты первыми, остальные по алфавиту. */
export function issuerOptions<T extends CatalogCompany>(companies: T[]): T[] {
  const banks = companies.filter((c) => c.category === "bank");
  const rank = (slug: string) => {
    const i = (POPULAR_ISSUERS as readonly string[]).indexOf(slug);
    return i === -1 ? POPULAR_ISSUERS.length : i;
  };
  return [...banks].sort((a, b) => rank(a.slug) - rank(b.slug) || a.name.localeCompare(b.name));
}

export type CardResolution =
  /** Не про карту или банк без упоминания системы. */
  | { status: "plain"; companySlug: string }
  /** Про карту: отзыв ложится на банк-эмитент, система — продуктом. */
  | { status: "card"; companySlug: string; system: CardSystem }
  /** Выбрана система, а банк не указан — спросить. */
  | { status: "need_issuer"; system: CardSystem };

/**
 * Куда положить отзыв. Выбрана платёжная система — нужен банк-эмитент.
 * Выбран банк и в тексте упомянута ровно одна система — отмечаем карту сами.
 */
export function resolveCard(
  companySlug: string,
  issuerSlug: string | null | undefined,
  text: string,
  companies: CatalogCompany[],
): CardResolution {
  if (isCardSystem(companySlug)) {
    const issuer = issuerSlug ? companies.find((c) => c.slug === issuerSlug && c.category === "bank") : null;
    return issuer
      ? { status: "card", companySlug: issuer.slug, system: companySlug }
      : { status: "need_issuer", system: companySlug };
  }
  const company = companies.find((c) => c.slug === companySlug);
  const system = company?.category === "bank" ? cardSystemInText(text) : null;
  return system ? { status: "card", companySlug, system } : { status: "plain", companySlug };
}
