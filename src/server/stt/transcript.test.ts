import { describe, expect, it } from "vitest";
import { allowedDistance, buildVoiceIndex, fixTranscript, phoneticKey, type VoiceCompany } from "./transcript";

/** Срез боевого справочника: названия и алиасы как в БД. */
const companies: VoiceCompany[] = [
  { slug: "hamkorbank", name: "Hamkorbank", category: "bank", aliases: ["Hamkorbank", "Хамкор банк", "Hamkor bank", "Хамкорбанк", "Hamkor"] },
  { slug: "kapitalbank", name: "Kapitalbank", category: "bank", aliases: ["Капиталбанк", "Kapital bank", "Apelsin", "Капитал банк", "Kapitalbank"] },
  { slug: "uzum-bank", name: "Uzum Bank", category: "bank", aliases: ["Узум банк", "Uzum Bank", "Узум Банк"] },
  { slug: "uzum-market", name: "Uzum Market", category: "services", aliases: ["Узум маркет", "Uzum", "Uzum Market"] },
  { slug: "tbc-bank", name: "TBC Bank", category: "bank", aliases: ["TBC", "тибиси", "tibisi", "ТБС Банк", "ТБС", "TBC Bank"] },
  { slug: "anorbank", name: "Anorbank", category: "bank", aliases: ["Anor bank", "Anorbank", "Анорбанк", "Анор банк"] },
  { slug: "ipoteka-bank", name: "Ipoteka Bank", category: "bank", aliases: ["ОТП банк", "Ipoteka Bank", "Ипотека банк", "OTP", "Ипотекабанк"] },
  { slug: "agrobank", name: "Agrobank", category: "bank", aliases: ["Агробанк", "Agrobank", "Agro bank", "Агро банк"] },
  { slug: "asakabank", name: "Asakabank", category: "bank", aliases: ["Асака банк", "Asakabank", "Асакабанк", "Asaka"] },
  { slug: "xalq-banki", name: "Xalq banki", category: "bank", aliases: ["Халк банк", "Народный банк", "Xalq bank", "Xalq banki"] },
  { slug: "nbu", name: "НБУ (Узнацбанк)", category: "bank", aliases: ["NBU", "НБУ", "Нацбанк", "Milliy bank", "Узнацбанк"] },
  { slug: "sqb", name: "SQB (Узпромстройбанк)", category: "bank", aliases: ["SQB", "СКБ", "Узпромстройбанк", "Sanoatqurilishbank"] },
  { slug: "aloqabank", name: "Aloqabank", category: "bank", aliases: ["Aloqa bank", "Aloqabank", "Алокабанк", "Алока банк"] },
  { slug: "davr-bank", name: "ABB Davr Bank", category: "bank", aliases: ["Даврбанк", "Давр банк", "Davr Bank", "Davrbank"] },
  { slug: "infinbank", name: "InfinBank", category: "bank", aliases: ["Инфинбанк", "InfinBank", "Infin bank", "Инфин банк"] },
  { slug: "orient-finans", name: "Orient Finans Bank (OFB)", category: "bank", aliases: ["Orient Finans", "Ориент Финанс", "OFB"] },
  { slug: "trustbank", name: "Trustbank", category: "bank", aliases: ["Траст банк", "Трастбанк", "Trustbank"] },
  { slug: "ipak-yoli", name: "Ipak Yo‘li Bank", category: "bank", aliases: ["Ipak Yo'li", "Ипак Йўли", "Ипак Йули"] },
  { slug: "turonbank", name: "Turonbank", category: "bank", aliases: ["Турон банк", "Turon bank", "Туронбанк"] },
  { slug: "turon-telecom", name: "Turon Telecom", category: "telecom", aliases: ["Turon Telecom", "Турон Телеком"] },
  { slug: "mikrokreditbank", name: "Mikrokreditbank", category: "bank", aliases: ["Микрокредитбанк", "Микрокредит банк"] },
  { slug: "hayot-bank", name: "Hayot Bank", category: "bank", aliases: ["Хаёт банк", "Хайот банк", "Hayot Bank"] },
  { slug: "poytaxt-bank", name: "Poytaxt Bank", category: "bank", aliases: ["Poytaxt Bank", "Пойтахт банк"] },
  { slug: "garant-bank", name: "Garant Bank", category: "bank", aliases: ["Garant Bank", "Гарант банк"] },
  { slug: "tenge-bank", name: "Tenge Bank", category: "bank", aliases: ["Tenge Bank", "Тенге банк"] },
  { slug: "universal-bank", name: "Universal Bank", category: "bank", aliases: ["Universal Bank", "Универсал банк"] },
  { slug: "click", name: "Click", category: "payments", aliases: ["Click", "Клик"] },
  { slug: "payme", name: "Payme", category: "payments", aliases: ["Payme", "Пейми", "Пэйми"] },
  { slug: "humo", name: "Humo", category: "payments", aliases: ["Humo", "Хумо"] },
  { slug: "uzcard", name: "Uzcard", category: "payments", aliases: ["Uzcard", "Узкард"] },
];

const index = buildVoiceIndex(companies);
const fix = (text: string) => fixTranscript(text, index);

describe("phoneticKey", () => {
  it("сводит кириллицу и латиницу к одному ключу", () => {
    expect(phoneticKey("Хамкор")).toBe(phoneticKey("Hamkor"));
    expect(phoneticKey("Хамкор")).toBe(phoneticKey("Xamkor"));
    expect(phoneticKey("Клик")).toBe(phoneticKey("Click"));
    expect(phoneticKey("Узкард")).toBe(phoneticKey("Uzcard"));
    expect(phoneticKey("Халқ")).toBe(phoneticKey("Xalq"));
    expect(phoneticKey("Ипак йўли")).toBe(phoneticKey("Ipak yuli"));
  });
});

describe("allowedDistance", () => {
  it("короткие сверяет точно, длинные — с опечатками", () => {
    expect(allowedDistance("nbu")).toBe(0);
    expect(allowedDistance("tenge")).toBe(1);
    expect(allowedDistance("kapitalbank")).toBe(2);
  });
});

/** Таблица «как распознал Kotib → что должно стать». */
const cases: { heard: string; expect: string; slug: string | null; note?: string }[] = [
  { heard: "хамкор банк списал 200 000 сум", expect: "Hamkorbank списал 200 000 сум", slug: "hamkorbank" },
  { heard: "Хамкорбанк не отвечает", expect: "Hamkorbank не отвечает", slug: "hamkorbank" },
  { heard: "xamkor bank kartani blokladi", expect: "Hamkorbank kartani blokladi", slug: "hamkorbank" },
  { heard: "хамкар банк не вернул деньги", expect: "Hamkorbank не вернул деньги", slug: "hamkorbank", note: "опечатка распознавателя" },
  { heard: "в капитал банке заблокировали карту", expect: "в Kapitalbank заблокировали карту", slug: "kapitalbank" },
  { heard: "капиталбанк молчит неделю", expect: "Kapitalbank молчит неделю", slug: "kapitalbank" },
  { heard: "мой капитал вырос за год", expect: "мой капитал вырос за год", slug: null, note: "капитал как деньги — не трогаем" },
  { heard: "нужен начальный капитал для бизнеса", expect: "нужен начальный капитал для бизнеса", slug: null },
  { heard: "ти би си банк не отвечает", expect: "TBC Bank не отвечает", slug: "tbc-bank" },
  { heard: "тибиси списал деньги", expect: "TBC Bank списал деньги", slug: "tbc-bank" },
  { heard: "ТБС банк заблокировал карту", expect: "TBC Bank заблокировал карту", slug: "tbc-bank" },
  { heard: "узум банк не вернул рассрочку", expect: "Uzum Bank не вернул рассрочку", slug: "uzum-bank" },
  { heard: "узум маркет не привёз заказ", expect: "Uzum Market не привёз заказ", slug: "uzum-market" },
  { heard: "анор банк списал комиссию", expect: "Anorbank списал комиссию", slug: "anorbank" },
  { heard: "ипотека банк не даёт справку", expect: "Ipoteka Bank не даёт справку", slug: "ipoteka-bank" },
  { heard: "хочу взять ипотеку на квартиру", expect: "хочу взять ипотеку на квартиру", slug: null, note: "ипотека как продукт" },
  { heard: "отп банк поднял ставку", expect: "Ipoteka Bank поднял ставку", slug: "ipoteka-bank" },
  { heard: "агро банк потерял платёж", expect: "Agrobank потерял платёж", slug: "agrobank" },
  { heard: "асака банк не отвечает", expect: "Asakabank не отвечает", slug: "asakabank" },
  { heard: "халк банки очередь три часа", expect: "Xalq banki очередь три часа", slug: "xalq-banki" },
  { heard: "народный банк не принял оплату", expect: "Xalq banki не принял оплату", slug: "xalq-banki" },
  { heard: "нбу не выдал справку", expect: "НБУ (Узнацбанк) не выдал справку", slug: "nbu" },
  { heard: "нацбанк потерял перевод", expect: "НБУ (Узнацбанк) потерял перевод", slug: "nbu" },
  { heard: "скб заблокировал счёт", expect: "SQB (Узпромстройбанк) заблокировал счёт", slug: "sqb" },
  { heard: "саноат банк не отвечает", expect: "SQB (Узпромстройбанк) не отвечает", slug: "sqb" },
  { heard: "алока банк не провёл платёж", expect: "Aloqabank не провёл платёж", slug: "aloqabank" },
  { heard: "давр банк списал дважды", expect: "ABB Davr Bank списал дважды", slug: "davr-bank" },
  { heard: "инфинбанк не вернул деньги", expect: "InfinBank не вернул деньги", slug: "infinbank" },
  { heard: "ориент финанс не отвечает", expect: "Orient Finans Bank (OFB) не отвечает", slug: "orient-finans" },
  { heard: "траст банк потерял документы", expect: "Trustbank потерял документы", slug: "trustbank" },
  { heard: "ипак йўли не открыл счёт", expect: "Ipak Yo‘li Bank не открыл счёт", slug: "ipak-yoli" },
  { heard: "турон банк не отвечает", expect: "Turonbank не отвечает", slug: "turonbank" },
  { heard: "турон телеком отключил интернет", expect: "Turon Telecom отключил интернет", slug: "turon-telecom" },
  { heard: "это было в городе турон", expect: "это было в городе турон", slug: null, note: "«Турон» сам по себе двусмысленный" },
  { heard: "микрокредит банк не выдал кредит", expect: "Mikrokreditbank не выдал кредит", slug: "mikrokreditbank" },
  { heard: "мкб не отвечает", expect: "Mikrokreditbank не отвечает", slug: "mikrokreditbank" },
  { heard: "хаёт банк не вернул страховку", expect: "Hayot Bank не вернул страховку", slug: "hayot-bank" },
  { heard: "пойтахт банк закрыл отделение", expect: "Poytaxt Bank закрыл отделение", slug: "poytaxt-bank" },
  { heard: "гарант банк не отвечает", expect: "Garant Bank не отвечает", slug: "garant-bank" },
  { heard: "тенге банк списал комиссию", expect: "Tenge Bank списал комиссию", slug: "tenge-bank" },
  { heard: "в банке деньги не вернули", expect: "в банке деньги не вернули", slug: null, note: "«деньги» не должны стать Tenge Bank" },
  { heard: "универсал банк потерял платёж", expect: "Universal Bank потерял платёж", slug: "universal-bank" },
  { heard: "клик не провёл платёж", expect: "Click не провёл платёж", slug: "click" },
  { heard: "я кликнул по ссылке и всё пропало", expect: "я кликнул по ссылке и всё пропало", slug: null },
  { heard: "пейми не вернул деньги", expect: "Payme не вернул деньги", slug: "payme" },
  { heard: "хумо карта не работает", expect: "Humo карта не работает", slug: "humo" },
  { heard: "узкард заблокировал карту", expect: "Uzcard заблокировал карту", slug: "uzcard" },
  { heard: "uz card ne rabotaet", expect: "Uzcard ne rabotaet", slug: "uzcard" },
  { heard: "в банке списали деньги с карты", expect: "в банке списали деньги с карты", slug: null, note: "компании нет" },
  { heard: "поддержка не отвечает уже неделю", expect: "поддержка не отвечает уже неделю", slug: null },
];

describe("fixTranscript: как распознал → что должно стать", () => {
  for (const c of cases) {
    it(`${c.heard} → ${c.expect}${c.note ? ` (${c.note})` : ""}`, () => {
      const result = fix(c.heard);
      expect(result.text).toBe(c.expect);
      expect(result.companySlug).toBe(c.slug);
    });
  }
});

describe("fixTranscript: особые случаи", () => {
  it("две компании — обе заменены, но компанию за человека не выбираем", () => {
    const result = fix("хамкор банк и узум банк оба молчат");
    expect(result.text).toBe("Hamkorbank и Uzum Bank оба молчат");
    expect(result.companySlug).toBeNull();
  });

  it("каноническое название не считается заменой", () => {
    const result = fix("Hamkorbank не отвечает");
    expect(result.replacements).toEqual([]);
    expect(result.companySlug).toBe("hamkorbank");
  });

  it("возвращает список замен для лога", () => {
    expect(fix("хамкор банк молчит").replacements).toEqual([{ from: "хамкор банк", to: "Hamkorbank" }]);
  });

  it("пустой текст и текст без компаний не ломают разбор", () => {
    expect(fix("")).toEqual({ text: "", companySlug: null, replacements: [] });
    expect(fix("Здравствуйте").text).toBe("Здравствуйте");
  });
});
