import { describe, expect, it } from "vitest";
import { cardSystemInText, issuerOptions, resolveCard } from "./issuer";

const companies = [
  { slug: "humo", name: "Humo", category: "payments" },
  { slug: "visa", name: "Visa", category: "payments" },
  { slug: "tbc-bank", name: "TBC Bank", category: "bank" },
  { slug: "agrobank", name: "Agrobank", category: "bank" },
  { slug: "uzum-bank", name: "Uzum Bank", category: "bank" },
  { slug: "beeline-uz", name: "Beeline", category: "telecom" },
];

describe("cardSystemInText", () => {
  it("находит систему на любом алфавите", () => {
    expect(cardSystemInText("Заблокировали карту Хумо вчера")).toBe("humo");
    expect(cardSystemInText("humo kartam bloklandi")).toBe("humo");
    expect(cardSystemInText("Оплата по Визе не прошла")).toBe("visa");
    expect(cardSystemInText("Оплата визой не прошла")).toBe("visa");
    expect(cardSystemInText("перевод с UzCard")).toBe("uzcard");
  });
  it("не угадывает, когда систем несколько или ни одной", () => {
    expect(cardSystemInText("перевёл с humo на uzcard")).toBe(null);
    expect(cardSystemInText("не работает приложение")).toBe(null);
    expect(cardSystemInText("гуманоид")).toBe(null);
  });
});

describe("resolveCard", () => {
  it("система без банка — спросить эмитента", () => {
    expect(resolveCard("humo", null, "карта", companies)).toEqual({ status: "need_issuer", system: "humo" });
    expect(resolveCard("humo", "beeline-uz", "карта", companies)).toEqual({ status: "need_issuer", system: "humo" });
  });
  it("система с банком — отзыв на банк, система продуктом", () => {
    expect(resolveCard("humo", "tbc-bank", "карта", companies)).toEqual({
      status: "card",
      companySlug: "tbc-bank",
      system: "humo",
    });
  });
  it("банк и упоминание системы в тексте — отмечаем карту сами", () => {
    expect(resolveCard("tbc-bank", null, "Моя карта Humo заблокирована", companies)).toEqual({
      status: "card",
      companySlug: "tbc-bank",
      system: "humo",
    });
    expect(resolveCard("tbc-bank", null, "не работает приложение", companies)).toEqual({
      status: "plain",
      companySlug: "tbc-bank",
    });
    expect(resolveCard("beeline-uz", null, "оплатил humo", companies)).toEqual({
      status: "plain",
      companySlug: "beeline-uz",
    });
  });
});

describe("issuerOptions", () => {
  it("только банки, популярные первыми", () => {
    expect(issuerOptions(companies).map((c) => c.slug)).toEqual(["tbc-bank", "uzum-bank", "agrobank"]);
  });
});
