/**
 * Справочные данные для переноса отзывов из открытых источников.
 * Компании, которых нет в справочнике, и варианты написания, по которым
 * их узнают в тексте поста (нужны и обычным пользователям, не только импорту).
 */

export const PUBLIC_SOURCE_NAME = "Facebook, группа потребителей";

export interface NewCompany {
  slug: string;
  name: string;
  /** Отрасль из таблицы categories: bank | payments | telecom | services. */
  category: string;
  aliases: string[];
}

/** Создаются при импорте, без кабинета (claimed_at остаётся пустым). */
export const NEW_COMPANIES: NewCompany[] = [
  {
    slug: "uztelecom",
    name: "Uztelecom",
    category: "telecom",
    aliases: ["Узтелеком", "UZTELECOM", "Узонлайн", "УзОнлайн", "Uzonline", "Uzonline internet"],
  },
  {
    slug: "zoodpay",
    name: "ZoodPay",
    category: "payments",
    aliases: ["Зудпей", "Зудпэй", "Зуд пей", "Zood Pay", "ZoodPay"],
  },
  {
    slug: "zoodmall",
    name: "ZoodMall",
    category: "services",
    aliases: ["Зудмолл", "Зуд молл", "Zood mall", "ZoodMall"],
  },
];

/** Посты, которые не переносим: риторический вопрос без события и т.п. */
export const SKIP_POSTS: Record<string, string> = {
  // Ucell: «нужно ли покупать телефон за 16 млн» — вопрос, а не случай.
  "https://www.facebook.com/share/p/1D1WGe8NXG": "риторический вопрос, нет события",
};

/**
 * Ручная привязка поста к компании: классификатор видит в тексте несколько брендов
 * экосистемы. Ключ — ссылка на пост (без хвостового «?»).
 */
export const COMPANY_BY_POST: Record<string, string> = {
  // Кешбэк на чеки Korzinka платит Uzum Bank, а не маркетплейс.
  "https://www.facebook.com/share/p/1AVjh3cc9F": "uzum-bank",
};

/** Варианты написания для компаний, которые в справочнике уже есть. */
export const EXTRA_ALIASES: { slug: string; aliases: string[] }[] = [
  { slug: "aloqabank", aliases: ["Алока банк", "Алокабанк", "Алока банка", "Aloqa bank"] },
  { slug: "nbu", aliases: ["НБУ банк", "Нацбанк", "Milliy", "Миллий", "Milliy ilova"] },
  { slug: "xalq-banki", aliases: ["Халк Банк", "Халк банки", "Xalq bank", "Халкбанк"] },
  { slug: "davr-bank", aliases: ["Даврбанк", "Давр банк", "Davrbank"] },
  { slug: "asakabank", aliases: ["Асака банк", "Асакабанк", "Asaka bank"] },
  { slug: "mikrokreditbank", aliases: ["Микрокредитбанк", "Микрокредит банк"] },
  { slug: "ipak-yoli", aliases: ["Ипак йули", "Ипак Йули", "Ipak Yuli", "Ipak yo'li"] },
  { slug: "asia-alliance", aliases: ["Azia Alliance Bank", "Азия Альянс", "Asia Alliance"] },
  { slug: "tenge-bank", aliases: ["Тенге банк", "TengeBank", "Tenge"] },
  { slug: "kapitalbank", aliases: ["Капитал банк", "Капиталбанк", "Kapital bank"] },
  { slug: "beeline-uz", aliases: ["Билайн", "Билайна", "Beeline"] },
  { slug: "korzinka", aliases: ["Корзинка", "Korzinka.uz"] },
  { slug: "perfectum", aliases: ["Perfectum", "Perfectum 5G", "Перфектум"] },
  { slug: "ucell", aliases: ["Ucell", "Юселл"] },
];
