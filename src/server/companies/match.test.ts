import { describe, expect, it } from "vitest";
import { findCompanyMentions, searchCompanies, type Catalog } from "./match";

const catalog: Catalog = {
  companies: [
    { id: "1", slug: "tbc-bank", name: "TBC Bank", category: "bank", aliases: ["TBC Bank", "TBC", "ТБС", "tibisi"] },
    { id: "2", slug: "uzum-bank", name: "Uzum Bank", category: "bank", aliases: ["Uzum Bank", "Узум банк"] },
    { id: "3", slug: "uzum-market", name: "Uzum Market", category: "services", aliases: ["Uzum Market", "Uzum"] },
    { id: "4", slug: "click", name: "Click", category: "payments", aliases: ["Click", "Клик"] },
    { id: "5", slug: "kapitalbank", name: "Kapitalbank", category: "bank", aliases: ["Kapitalbank", "Капиталбанк"] },
    { id: "6", slug: "ipak-yoli", name: "Ipak Yo'li Bank", category: "bank", aliases: ["Ipak Yo'li", "Ипак Йули"] },
  ],
  topics: [],
};

const slugs = (text: string) => findCompanyMentions(text, catalog).map((m) => m.company.slug);

describe("findCompanyMentions", () => {
  it("finds aliases in Russian and Uzbek, with Uzbek suffixes", () => {
    expect(slugs("ТБС заблокировал карту")).toEqual(["tbc-bank"]);
    expect(slugs("tbcdan pul yechildi")).toEqual(["tbc-bank"]);
    expect(slugs("Kapitalbankka 3 kun yozdim")).toEqual(["kapitalbank"]);
  });

  it("prefers the longer alias when they overlap", () => {
    expect(slugs("Uzum Bank kartasi ishlamayapti")).toEqual(["uzum-bank"]);
    expect(slugs("заказ в Uzum не пришёл")).toEqual(["uzum-market"]);
  });

  it("does not match inside other words", () => {
    expect(slugs("кликнул на кнопку, ничего")).toEqual([]);
  });

  it("returns several companies when several are mentioned", () => {
    expect(slugs("перевод с Click на карту TBC не дошёл").sort()).toEqual(["click", "tbc-bank"]);
  });
});

describe("searchCompanies", () => {
  it("ranks exact and prefix matches first", () => {
    expect(searchCompanies("uzum", catalog).map((c) => c.slug)).toEqual(["uzum-market", "uzum-bank"]);
    expect(searchCompanies("тбс", catalog).map((c) => c.slug)).toEqual(["tbc-bank"]);
    expect(searchCompanies("x", catalog)).toEqual([]);
  });

  // В открытых данных апостроф приходит четырьмя разными символами.
  it("finds a name whatever apostrophe is typed", () => {
    for (const q of ["Ipak Yo'li", "Ipak Yo\u2018li", "Ipak Yo\u02BBli", "Ipak Yo\u2019li"]) {
      expect(searchCompanies(q, catalog).map((c) => c.slug), q).toEqual(["ipak-yoli"]);
    }
  });
});
