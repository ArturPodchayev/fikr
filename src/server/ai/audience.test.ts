import { describe, expect, it, vi } from "vitest";

/**
 * Сегмент клиента: физлицо или юрлицо. Решает классификатор, пользователя
 * ни бот, ни форма об этом не спрашивают. Сомнение — всегда retail.
 */

vi.mock("@/server/llm", () => ({ getLlm: () => null }));

const {
  audienceFromQuery,
  businessSigns,
  classifyAudienceBatch,
  heuristicAudience,
  isAudience,
  segmentForAudience,
} = await import("./audience");

const BUSINESS: [string, string][] = [
  ["ru: МЧЖ и расчётный счёт", "Наша МЧЖ третий день не может провести платёж с расчётного счёта, деньги зависли."],
  ["ru: корпоративная карта", "По корпоративной карте компании отказ на каждой второй операции в терминале."],
  ["ru: зарплатный проект", "Подключили зарплатный проект, сотрудникам наши деньги не дошли до карт."],
  ["ru: эквайринг", "Эквайринг в магазине не работает с утра, терминал пишет ошибку связи."],
  ["ru: ВЭД и валютный контроль", "Валютный контроль не принимает экспортный контракт, платёж по ВЭД висит неделю."],
  ["uz: YaTT va hisob raqam", "YaTT sifatida ochgan hisob raqamimga pul tushmayapti, uchinchi kun."],
  ["uz: kompaniyamiz", "Kompaniyamiz biznes ilovasiga kira olmayapti, xodimlarimiz oylikni ko'ra olmayapti."],
  ["ru: ИНН/STIR", "Просим сверить ИНН организации, в выписке чужие реквизиты."],
  ["ru: онлайн-касса", "Онлайн-касса не отправляет чеки в налоговую, фискальный модуль отвалился."],
  ["ru: говорит от фирмы", "Наша компания платит за обслуживание, а заявки от нас игнорируют второй месяц."],
  // Как пишут на самом деле: «юр.лицо» вместо «юридическое лицо» (отзыв #52).
  ["ru: юр.лицо сокращением", "Я клиент банка (юр.лицо), не могу открыть интернет-банкинг, ключи не видит."],
];

const RETAIL: [string, string][] = [
  ["ru: карта заблокирована", "Заблокировали мою карту без объяснений, в поддержке говорят ждать десять дней."],
  ["ru: двойное списание", "Списали дважды 89 000 сум за интернет, деньги не вернули."],
  ["uz: ilova ishlamayapti", "Ilova ishlamayapti, kartamdagi pulni ko'ra olmayapti, qo'llab-quvvatlash javob bermayapti."],
  ["uz: bankomat", "Bankomat pulni yutib yubordi, 500 ming so'm hisobdan yechildi."],
  ["ru: зарплату получаю как сотрудник", "Зарплату перечислили, а на карту деньги не пришли, хотя в приложении списание есть."],
  ["ru: кредит", "Взял кредит на телефон, проценты выше, чем обещали в отделении."],
  ["ru: вклад", "Закрыл вклад досрочно, проценты пересчитали без предупреждения."],
  ["uz: o'tkazma", "Pul o'tkazmasi yetib bormadi, kecha kechqurun yuborgandim."],
  ["ru: перевод не дошёл", "Перевод другу не дошёл, деньги списались с моего счёта."],
  ["ru: мнение без деталей", "Худший сервис, больше никому не советую."],
];

describe("heuristicAudience", () => {
  it.each(BUSINESS)("юрлицо — %s", (_name, text) => {
    expect(heuristicAudience(text)).toBe("business");
    expect(businessSigns(text).length).toBeGreaterThan(0);
  });

  it.each(RETAIL)("физлицо — %s", (_name, text) => {
    expect(heuristicAudience(text)).toBe("retail");
    expect(businessSigns(text)).toEqual([]);
  });

  it("сомнение — retail: пустой и бессвязный текст", () => {
    expect(heuristicAudience("")).toBe("retail");
    expect(heuristicAudience("ааа")).toBe("retail");
  });
});

describe("classifyAudienceBatch", () => {
  it("без LLM размечает пачку по словам, сохраняя порядок", async () => {
    const texts = [BUSINESS[0][1], RETAIL[0][1], BUSINESS[4][1]];
    expect(await classifyAudienceBatch(texts)).toEqual(["business", "retail", "business"]);
  });

  it("пустая пачка — пустой ответ", async () => {
    expect(await classifyAudienceBatch([])).toEqual([]);
  });
});

describe("segmentForAudience", () => {
  it("маппится на сегмент отзывов стора один в один, 'all' — без фильтра", () => {
    expect(segmentForAudience("business")).toBe("business");
    expect(segmentForAudience("retail")).toBe("retail");
    expect(segmentForAudience("all")).toBeNull();
  });

  it("isAudience не пускает чужие значения", () => {
    expect(isAudience("retail")).toBe(true);
    expect(isAudience("all")).toBe(false);
    expect(isAudience(null)).toBe(false);
  });
});

describe("audienceFromQuery", () => {
  it("выбор из URL важнее сегмента сотрудника", () => {
    expect(audienceFromQuery("business", "retail")).toBe("business");
    expect(audienceFromQuery("all", "retail")).toBe("all");
  });

  it("без ?aud= — сегмент сотрудника, а у него нет — все отзывы", () => {
    expect(audienceFromQuery(undefined, "retail")).toBe("retail");
    expect(audienceFromQuery(undefined, null)).toBe("all");
  });

  it("мусор в ?aud= не ломает кабинет", () => {
    expect(audienceFromQuery("retail'; drop table", "business")).toBe("business");
    expect(audienceFromQuery("", null)).toBe("all");
    expect(audienceFromQuery(["business", "retail"], null)).toBe("business");
  });
});
