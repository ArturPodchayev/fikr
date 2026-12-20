/**
 * Стартовые справочники. Компании — из открытых данных (названия),
 * пилоты помечены isPilot. Сид идемпотентен: повторный запуск ничего не дублирует.
 */

export interface SeedCategory {
  slug: string;
  nameUz: string;
  nameRu: string;
  sort: number;
}

export interface SeedTopic {
  slug: string;
  nameUz: string;
  nameRu: string;
  /** null — общая тема для любой отрасли */
  category: string | null;
}

export interface SeedCompany {
  slug: string;
  name: string;
  category: string;
  isPilot?: boolean;
  descriptionUz?: string;
  descriptionRu?: string;
  aliases: string[];
}

export const CATEGORIES: SeedCategory[] = [
  { slug: "bank", nameUz: "Banklar", nameRu: "Банки", sort: 10 },
  { slug: "payments", nameUz: "To'lov tizimlari", nameRu: "Платёжные сервисы", sort: 20 },
  { slug: "telecom", nameUz: "Aloqa operatorlari", nameRu: "Операторы связи", sort: 30 },
  { slug: "media", nameUz: "OAV va nashrlar", nameRu: "СМИ и издания", sort: 40 },
  { slug: "services", nameUz: "Xizmatlar", nameRu: "Услуги", sort: 90 },
];

export const TOPICS: SeedTopic[] = [
  // общие
  { slug: "support_silent", nameUz: "Qo'llab-quvvatlash javob bermaydi", nameRu: "Поддержка не отвечает", category: null },
  { slug: "poor_service", nameUz: "Yomon xizmat ko'rsatish", nameRu: "Плохое обслуживание", category: null },
  { slug: "fraud", nameUz: "Firibgarlik", nameRu: "Мошенничество", category: null },
  { slug: "app_bug", nameUz: "Ilova yoki sayt ishlamayapti", nameRu: "Сбой приложения или сайта", category: null },
  { slug: "hidden_fees", nameUz: "Yashirin to'lovlar", nameRu: "Скрытые комиссии", category: null },
  { slug: "refund", nameUz: "Pulni qaytarish", nameRu: "Возврат денег", category: null },
  { slug: "personal_data", nameUz: "Shaxsiy ma'lumotlar", nameRu: "Персональные данные", category: null },
  { slug: "other", nameUz: "Boshqa", nameRu: "Другое", category: null },
  // банки
  { slug: "card_blocked", nameUz: "Karta bloklandi", nameRu: "Блокировка карты", category: "bank" },
  { slug: "transfer_failed", nameUz: "O'tkazma yetib bormadi", nameRu: "Перевод не дошёл", category: "bank" },
  { slug: "loan", nameUz: "Kredit va muddatli to'lov", nameRu: "Кредит и рассрочка", category: "bank" },
  { slug: "deposit", nameUz: "Omonat", nameRu: "Вклад", category: "bank" },
  { slug: "atm", nameUz: "Bankomat", nameRu: "Банкомат", category: "bank" },
  { slug: "debt_collection", nameUz: "Qarz bo'yicha qo'ng'iroqlar", nameRu: "Звонки по долгам, коллекторы", category: "bank" },
  // платёжки
  { slug: "payment_failed", nameUz: "To'lov o'tmadi", nameRu: "Платёж не прошёл", category: "payments" },
  { slug: "double_charge", nameUz: "Ikki marta yechildi", nameRu: "Двойное списание", category: "payments" },
  { slug: "account_blocked", nameUz: "Hisob bloklandi", nameRu: "Блокировка аккаунта", category: "payments" },
  { slug: "cashback", nameUz: "Keshbek", nameRu: "Кэшбэк", category: "payments" },
  // связь
  { slug: "no_signal", nameUz: "Aloqa yo'q", nameRu: "Нет связи", category: "telecom" },
  { slug: "internet_speed", nameUz: "Internet sekin", nameRu: "Медленный интернет", category: "telecom" },
  { slug: "unwanted_charges", nameUz: "Pullik obunalar", nameRu: "Платные подписки и списания", category: "telecom" },
  { slug: "tariff_change", nameUz: "Tarif o'zgardi", nameRu: "Изменение тарифа", category: "telecom" },
  // услуги
  { slug: "delivery_delay", nameUz: "Kechikish", nameRu: "Задержка, срыв сроков", category: "services" },
  { slug: "quality", nameUz: "Sifat", nameRu: "Качество услуги", category: "services" },
  { slug: "contract_terms", nameUz: "Shartnoma shartlari", nameRu: "Условия договора", category: "services" },
];

export const COMPANIES: SeedCompany[] = [
  // ---- пилоты
  {
    slug: "tbc-bank",
    name: "TBC Bank",
    category: "bank",
    isPilot: true,
    aliases: ["TBC", "ТБС", "ТБС Банк", "TBC Bank Uzbekistan", "tibisi", "тибиси"],
  },
  {
    slug: "n12",
    name: "N12",
    category: "services",
    isPilot: true,
    descriptionUz: "Event-agentlik",
    descriptionRu: "Ивент-агентство",
    aliases: ["N12", "Н12", "N 12", "en12"],
  },
  {
    slug: "insight",
    name: "Insight",
    category: "services",
    isPilot: true,
    descriptionUz: "Marketing tadqiqotlari uchun SaaS",
    descriptionRu: "SaaS для маркетинговых исследований",
    aliases: ["Insight", "Инсайт", "insayt"],
  },

  // ---- банки
  { slug: "nbu", name: "O'zmilliybank (NBU)", category: "bank", aliases: ["NBU", "Национальный банк", "Milliy bank", "Нацбанк", "O'zmilliybank"] },
  { slug: "kapitalbank", name: "Kapitalbank", category: "bank", aliases: ["Капиталбанк", "Kapital bank", "Apelsin"] },
  { slug: "hamkorbank", name: "Hamkorbank", category: "bank", aliases: ["Хамкорбанк", "Hamkor"] },
  { slug: "ipoteka-bank", name: "Ipoteka Bank", category: "bank", aliases: ["Ипотека банк", "Ipoteka", "OTP"] },
  { slug: "asakabank", name: "Asakabank", category: "bank", aliases: ["Асакабанк", "Asaka"] },
  { slug: "agrobank", name: "Agrobank", category: "bank", aliases: ["Агробанк"] },
  { slug: "xalq-banki", name: "Xalq banki", category: "bank", aliases: ["Халк банк", "Народный банк", "Xalq bank"] },
  { slug: "sqb", name: "SQB", category: "bank", aliases: ["Узпромстройбанк", "O'zsanoatqurilishbank", "СКБ"] },
  { slug: "aloqabank", name: "Aloqabank", category: "bank", aliases: ["Алокабанк", "Aloqa bank"] },
  { slug: "turonbank", name: "Turonbank", category: "bank", aliases: ["Туронбанк"] },
  { slug: "infinbank", name: "InFinBank", category: "bank", aliases: ["Инфинбанк", "Infin"] },
  { slug: "orient-finans", name: "Orient Finans Bank", category: "bank", aliases: ["Ориент Финанс", "OFB"] },
  { slug: "trustbank", name: "Trustbank", category: "bank", aliases: ["Трастбанк"] },
  { slug: "davr-bank", name: "Davr Bank", category: "bank", aliases: ["Давр банк"] },
  { slug: "ipak-yoli", name: "Ipak Yo'li Bank", category: "bank", aliases: ["Ипак Йули", "Ipak Yuli"] },
  { slug: "anorbank", name: "Anorbank", category: "bank", aliases: ["Анорбанк", "Anor"] },
  { slug: "uzum-bank", name: "Uzum Bank", category: "bank", aliases: ["Узум банк"] },
  { slug: "hayot-bank", name: "Hayot Bank", category: "bank", aliases: ["Хаёт банк"] },
  { slug: "tenge-bank", name: "Tenge Bank", category: "bank", aliases: ["Тенге банк"] },
  { slug: "mikrokreditbank", name: "Mikrokreditbank", category: "bank", aliases: ["Микрокредитбанк"] },
  { slug: "octobank", name: "Octobank", category: "bank", aliases: ["Октобанк", "Ravnaq bank"] },
  { slug: "garant-bank", name: "Garant Bank", category: "bank", aliases: ["Гарант банк"] },
  { slug: "poytaxt-bank", name: "Poytaxt Bank", category: "bank", aliases: ["Пойтахт банк"] },
  { slug: "avo-bank", name: "AVO Bank", category: "bank", aliases: ["АВО банк", "Avo"] },
  { slug: "asia-alliance", name: "Asia Alliance Bank", category: "bank", aliases: ["Азия Альянс", "AAB"] },

  // ---- платёжные сервисы
  { slug: "click", name: "Click", category: "payments", aliases: ["Клик", "Click Evolution", "Click Up"] },
  { slug: "payme", name: "Payme", category: "payments", aliases: ["Пейми", "Пэйми", "Paycom"] },
  { slug: "paynet", name: "Paynet", category: "payments", aliases: ["Пайнет", "Пейнет"] },
  { slug: "uzcard", name: "Uzcard", category: "payments", aliases: ["Узкард"] },
  { slug: "humo", name: "Humo", category: "payments", aliases: ["Хумо"] },
  { slug: "visa", name: "Visa", category: "payments", aliases: ["Виза", "VISA", "виза"] },
  { slug: "upay", name: "Upay", category: "payments", aliases: ["Юпей", "Упей"] },
  { slug: "oson", name: "Oson", category: "payments", aliases: ["Осон"] },
  { slug: "alif", name: "Alif", category: "payments", aliases: ["Алиф", "Alif Moliya", "Alif Nasiya"] },
  { slug: "uzum-nasiya", name: "Uzum Nasiya", category: "payments", aliases: ["Узум насия", "Uzum рассрочка"] },
  {
    slug: "imanpay",
    name: "Imanpay",
    category: "payments",
    descriptionUz: "Islomiy muddatli to'lov (BNPL): tovarni hozir olib, foizsiz bo'lib to'lash.",
    descriptionRu: "Исламская рассрочка (BNPL): покупка сейчас, оплата частями без процентов.",
    aliases: ["Iman Pay", "IMAN Pay", "Imon Pay", "Imonpay", "Иманпэй", "Иманпей", "Иман пэй", "Иман пей", "Имон пей"],
  },
  {
    slug: "iman-invest",
    name: "Iman Invest",
    category: "payments",
    descriptionUz: "Halol investitsiyalar ilovasi: islomiy moliya tamoyillariga mos aksiyalar va fondlar.",
    descriptionRu: "Приложение халяльных инвестиций: акции и фонды по принципам исламских финансов.",
    aliases: ["Iman Invest", "IMAN Invest", "Imaninvest", "Imon Invest", "Иман инвест", "Иманинвест", "Имон инвест"],
  },

  // ---- операторы связи
  { slug: "ucell", name: "Ucell", category: "telecom", aliases: ["Юселл", "Юсел"] },
  { slug: "beeline-uz", name: "Beeline", category: "telecom", aliases: ["Билайн", "Beeline Uzbekistan"] },
  { slug: "mobiuz", name: "Mobiuz", category: "telecom", aliases: ["Мобиуз", "UMS"] },
  { slug: "uzmobile", name: "Uzmobile", category: "telecom", aliases: ["Узмобайл", "Uztelecom", "Узтелеком"] },
  { slug: "perfectum", name: "Perfectum Mobile", category: "telecom", aliases: ["Перфектум"] },
  { slug: "turon-telecom", name: "Turon Telecom", category: "telecom", aliases: ["Турон Телеком"] },
  { slug: "sarkor", name: "Sarkor Telecom", category: "telecom", aliases: ["Саркор"] },
  { slug: "comnet", name: "Comnet", category: "telecom", aliases: ["Комнет"] },

  // ---- СМИ
  { slug: "kun-uz", name: "Kun.uz", category: "media", aliases: ["Kun.uz", "Кун.уз", "kun uz", "Kunuz"] },

  // ---- услуги
  { slug: "uzum-market", name: "Uzum Market", category: "services", aliases: ["Узум маркет", "Uzum"] },
  { slug: "yandex-go", name: "Yandex Go", category: "services", aliases: ["Яндекс Go", "Яндекс такси", "Yandex taxi"] },
  { slug: "express24", name: "Express24", category: "services", aliases: ["Экспресс24"] },
  { slug: "korzinka", name: "Korzinka", category: "services", aliases: ["Корзинка"] },
];
