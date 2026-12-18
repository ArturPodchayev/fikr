/**
 * Демо-жалобы для показа жюри. Всё помечено is_demo и удаляется одной командой.
 * На сайте каждая демо-жалоба несёт плашку «Демо».
 */
export type DemoUrgency = "low" | "normal" | "high" | "critical";

export interface DemoComplaint {
  company: string;
  topic: string;
  lang: "uz" | "ru";
  title: string;
  body: string;
  urgency: DemoUrgency;
  amountUzs?: number;
  fraud?: boolean;
  regulator?: boolean;
  churn?: boolean;
  /** Сколько часов назад опубликована. */
  ageHours: number;
  reply?: { afterHours: number; body: string };
  /** Вердикт автора через `afterHours` после ответа. */
  verdict?: { resolved: boolean; rating?: number; afterHours: number };
}

export const DEMO_COMPLAINTS: DemoComplaint[] = [
  {
    company: "tbc-bank",
    topic: "card_blocked",
    lang: "ru",
    title: "Карту заблокировали без объяснений",
    body: "Утром карта перестала проходить в магазине, в приложении статус «заблокирована». В чате поддержки ответили, что это проверка, но сроков не назвали. На карте зарплата, без неё никак.",
    urgency: "high",
    ageHours: 30,
    reply: { afterHours: 2, body: "Здравствуйте! Карта попала под автоматическую проверку операций. Мы её разблокировали, ограничение снято. Приносим извинения за неудобства." },
    verdict: { resolved: true, rating: 5, afterHours: 1 },
  },
  {
    company: "tbc-bank",
    topic: "transfer_failed",
    lang: "uz",
    title: "O'tkazma 2 kundan beri yetib bormadi",
    body: "Ikki kun oldin onamga 1,2 mln so'm o'tkazdim. Pul kartamdan yechildi, lekin onamning kartasiga tushmadi. Ilovada \"bajarildi\" deb turibdi.",
    urgency: "high",
    amountUzs: 1_200_000,
    ageHours: 52,
    reply: { afterHours: 5, body: "Assalomu alaykum! O'tkazma qabul qiluvchi bankda to'xtab qolgan edi. So'rov yubordik, mablag' bugun kun oxirigacha tushadi." },
    verdict: { resolved: true, rating: 4, afterHours: 20 },
  },
  {
    company: "tbc-bank",
    topic: "hidden_fees",
    lang: "ru",
    title: "Списали комиссию за обслуживание, о которой не предупреждали",
    body: "В выписке появилось списание 15 000 сум «за обслуживание». При открытии карты говорили, что обслуживание бесплатное. Хочу понять, за что это.",
    urgency: "normal",
    amountUzs: 15_000,
    ageHours: 20,
    reply: { afterHours: 6, body: "Добрый день! Комиссия списана по тарифу за SMS-информирование. Мы вернули сумму и отключили услугу, раз вы её не подключали осознанно." },
  },
  {
    company: "n12",
    topic: "delivery_delay",
    lang: "ru",
    title: "Подрядчик сорвал сроки монтажа сцены",
    body: "Заказывали оформление корпоратива. Монтаж обещали к 16:00, к 18:00 сцена ещё не была готова, гости ждали в холле. Хочу понять, как компенсируете.",
    urgency: "normal",
    ageHours: 70,
    reply: { afterHours: 3, body: "Здравствуйте! Задержка — наша ошибка: подрядчик по свету опоздал на площадку. Вернём 20% стоимости монтажа, менеджер свяжется с вами сегодня." },
    verdict: { resolved: true, rating: 4, afterHours: 26 },
  },
  {
    company: "n12",
    topic: "contract_terms",
    lang: "uz",
    title: "Shartnomadagi narx oxirida o'zgardi",
    body: "Tadbirdan keyin yakuniy hisobda shartnomadagidan ko'proq summa chiqdi. Qo'shimcha xizmatlar haqida oldindan aytilmagan edi.",
    urgency: "normal",
    ageHours: 40,
    reply: { afterHours: 8, body: "Assalomu alaykum! Hisobni qayta tekshirdik: qo'shimcha xizmat noto'g'ri qo'shilgan. Tuzatilgan hisobni yubordik." },
    verdict: { resolved: false, rating: 3, afterHours: 10 },
  },
  {
    company: "insight",
    topic: "app_bug",
    lang: "ru",
    title: "Отчёт по опросу не выгружается в Excel",
    body: "Третий день не могу выгрузить результаты опроса: кнопка экспорта крутится и выдаёт ошибку. Завтра презентация для клиента.",
    urgency: "high",
    ageHours: 26,
    reply: { afterHours: 1.5, body: "Здравствуйте! Нашли ошибку при выгрузке больших опросов, исправление уже на проде. Файл выслали вам на почту вручную, чтобы успели к презентации." },
    verdict: { resolved: true, rating: 5, afterHours: 2 },
  },
  {
    company: "insight",
    topic: "support_silent",
    lang: "uz",
    title: "Tarifni almashtirish bo'yicha javob yo'q",
    body: "Bir haftadan beri tarifni o'zgartirish haqida yozyapman, faqat avtomatik javob keladi.",
    urgency: "low",
    ageHours: 9,
  },
  {
    company: "kapitalbank",
    topic: "loan",
    lang: "ru",
    title: "Не пересчитали платёж после досрочного погашения",
    body: "Внёс досрочно 5 млн сум по кредиту, но ежемесячный платёж остался прежним. В отделении сказали ждать, прошло уже две недели.",
    urgency: "normal",
    amountUzs: 5_000_000,
    ageHours: 100,
  },
  {
    company: "nbu",
    topic: "atm",
    lang: "uz",
    title: "Bankomat pulni bermadi, lekin yechib oldi",
    body: "Bankomatdan 500 ming so'm yechmoqchi edim. Pul chiqmadi, lekin kartadan yechildi. Chek ham chiqmadi.",
    urgency: "high",
    amountUzs: 500_000,
    ageHours: 80,
  },
  {
    company: "payme",
    topic: "double_charge",
    lang: "ru",
    title: "Оплата за интернет списалась дважды",
    body: "Оплатил домашний интернет, приложение зависло, и платёж прошёл два раза по 150 000 сум. Провайдер видит только один.",
    urgency: "normal",
    amountUzs: 150_000,
    ageHours: 34,
    reply: { afterHours: 4, body: "Здравствуйте! Второй платёж отменён, деньги вернутся на карту в течение 1–3 рабочих дней." },
    verdict: { resolved: true, rating: 4, afterHours: 30 },
  },
  {
    company: "click",
    topic: "account_blocked",
    lang: "uz",
    title: "Hisobim sababsiz bloklandi",
    body: "Ilovaga kirsam, hisob bloklangan deb chiqyapti. Operatorga qo'ng'iroq qildim, 40 daqiqa kutib, javob olmadim.",
    urgency: "high",
    ageHours: 12,
    reply: { afterHours: 2, body: "Assalomu alaykum! Hisob xavfsizlik tekshiruvi uchun vaqtincha bloklangan. Shaxsingizni tasdiqlash uchun chatga yozing — 15 daqiqada ochamiz." },
  },
  {
    company: "uzcard",
    topic: "fraud",
    lang: "ru",
    title: "Мошенники списали деньги после звонка «из банка»",
    body: "Позвонили, представились службой безопасности, попросили код из SMS. Через минуту с карты ушло 2,4 млн сум. Карту заблокировал, жду ответа.",
    urgency: "critical",
    amountUzs: 2_400_000,
    fraud: true,
    ageHours: 5,
  },
  {
    company: "beeline-uz",
    topic: "unwanted_charges",
    lang: "ru",
    title: "Подключили платную подписку без согласия",
    body: "С баланса каждый день списывается 990 сум за какой-то контент. Я ничего не подключал. Если не отключат и не вернут — уйду к другому оператору.",
    urgency: "normal",
    churn: true,
    ageHours: 60,
    reply: { afterHours: 10, body: "Здравствуйте! Подписка отключена, списания за последние 30 дней вернули на баланс." },
    verdict: { resolved: true, rating: 3, afterHours: 8 },
  },
  {
    company: "ucell",
    topic: "internet_speed",
    lang: "uz",
    title: "Chilonzorda internet juda sekin",
    body: "Bir haftadan beri kechqurun mobil internet deyarli ishlamaydi, 4G belgisi bor, lekin sahifalar ochilmaydi.",
    urgency: "normal",
    ageHours: 45,
    reply: { afterHours: 12, body: "Assalomu alaykum! Hududdagi tayanch stansiyada yuklama yuqori. Muhandislar ishlamoqda, hafta oxirigacha yaxshilanadi." },
    verdict: { resolved: false, rating: 2, afterHours: 24 },
  },
  {
    company: "uzmobile",
    topic: "tariff_change",
    lang: "ru",
    title: "Тариф поменяли без уведомления",
    body: "Абонентская плата выросла с 35 до 49 тысяч, никаких SMS не приходило. Хочу вернуть старый тариф.",
    urgency: "low",
    ageHours: 90,
  },
  {
    company: "uzum-market",
    topic: "refund",
    lang: "uz",
    title: "Qaytarilgan tovar uchun pul qaytmadi",
    body: "Naushnikni qaytardim, punkt qabul qildi. 10 kun o'tdi, pul hali ham qaytmadi.",
    urgency: "normal",
    amountUzs: 320_000,
    ageHours: 28,
    reply: { afterHours: 7, body: "Assalomu alaykum! Qaytarish tasdiqlandi, mablag' kartangizga yuborildi." },
    verdict: { resolved: true, rating: 5, afterHours: 15 },
  },
  {
    company: "yandex-go",
    topic: "quality",
    lang: "ru",
    title: "Водитель взял больше, чем показало приложение",
    body: "В приложении была цена 18 000 сум, водитель потребовал 30 000 наличными, сказал, что «пробки». Чек в приложении — 18 000.",
    urgency: "normal",
    amountUzs: 12_000,
    ageHours: 0.6,
  },
  {
    company: "humo",
    topic: "payment_failed",
    lang: "uz",
    title: "Kommunal to'lov o'tmadi, pul yechildi",
    body: "Gaz uchun to'lov qildim, xato chiqdi, lekin kartadan pul yechildi. Kvitansiya yo'q.",
    urgency: "normal",
    amountUzs: 85_000,
    ageHours: 0.3,
  },
];
