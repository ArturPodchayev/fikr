import { describe, expect, it } from "vitest";
import { matchCompanies, type CompanyOption } from "./match-companies";

// Срез справочника: имена латиницей, алиасы — как их заливает companies:aliases.
const COMPANIES: CompanyOption[] = [
  { slug: "hamkorbank", name: "Hamkorbank", aliases: ["Hamkorbank", "Хамкор", "Хамкорбанк", "Xamkorbank"] },
  { slug: "tbc-bank", name: "TBC Bank", aliases: ["TBC Bank", "ТБС", "ТиБиСи", "Тибиси"] },
  { slug: "uzum-bank", name: "Uzum Bank", aliases: ["Uzum Bank", "Узумбанк"] },
  { slug: "kapitalbank", name: "Kapitalbank", aliases: ["Kapitalbank", "Капиталбанк"] },
  { slug: "ipak-yoli", name: "Ipak Yo'li Bank", aliases: ["Ipak Yo'li Bank", "Ипак йули", "Ипакйули"] },
  { slug: "nbu", name: "NBU", aliases: ["NBU", "НБУ", "Нацбанк"] },
];

const slugs = (q: string) => matchCompanies(q, COMPANIES).map((c) => c.slug);

describe("matchCompanies", () => {
  it("находит по кириллице то, что в справочнике латиницей", () => {
    expect(slugs("хамкор")[0]).toBe("hamkorbank");
    expect(slugs("Хамкорбанк")[0]).toBe("hamkorbank");
    expect(slugs("узум")[0]).toBe("uzum-bank");
    expect(slugs("капитал")[0]).toBe("kapitalbank");
  });

  it("сводит x/h и q/k: «Xamkor» и «хамкор» — одно и то же", () => {
    expect(slugs("xamkor")[0]).toBe("hamkorbank");
    expect(slugs("hamkor")[0]).toBe("hamkorbank");
  });

  it("находит по произносимому алиасу", () => {
    expect(slugs("тибиси")[0]).toBe("tbc-bank");
    expect(slugs("нацбанк")[0]).toBe("nbu");
    expect(slugs("ипак йули")[0]).toBe("ipak-yoli");
  });

  it("терпит опечатку в длинном названии", () => {
    expect(slugs("хамкорбакн")).toContain("hamkorbank");
  });

  it("не отвечает на слишком короткий и на посторонний запрос", () => {
    expect(slugs("х")).toEqual([]);
    expect(slugs("погода в ташкенте")).toEqual([]);
  });

  it("отдаёт не больше шести подсказок", () => {
    expect(matchCompanies("ban", COMPANIES).length).toBeLessThanOrEqual(6);
  });
});

describe("опечатки не притягивают чужое", () => {
  it("«нацбанк» не дотягивается до TBC Bank", () => {
    expect(slugs("нацбанк")).toEqual(["nbu"]);
  });
});
