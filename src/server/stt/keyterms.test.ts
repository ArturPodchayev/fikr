import { describe, expect, it } from "vitest";
import { keytermsForCompany, sttKeyterms } from "./keyterms";

const bank = (slug: string, name: string) => ({ slug, name, category: "bank" });

describe("keytermsForCompany", () => {
  it("каноническое имя и один-два варианта произношения", () => {
    expect(keytermsForCompany(bank("hamkorbank", "Hamkorbank"))).toEqual(["Hamkorbank", "Хамкор"]);
    expect(keytermsForCompany(bank("tbc-bank", "TBC Bank"))).toEqual(["TBC Bank", "ТБС", "ТиБиСи"]);
    expect(keytermsForCompany(bank("kapitalbank", "Kapitalbank"))).toEqual(["Kapitalbank", "Капитал"]);
  });

  it("фонетический дубль имени в подсказки не идёт", () => {
    const terms = keytermsForCompany(bank("anorbank", "Anorbank"));
    expect(terms[0]).toBe("Anorbank");
    expect(terms).not.toContain("Anorbank ");
    expect(new Set(terms).size).toBe(terms.length);
  });
});

describe("sttKeyterms", () => {
  const companies = [
    bank("hamkorbank", "Hamkorbank"),
    bank("kapitalbank", "Kapitalbank"),
    bank("tenge-bank", "Tenge Bank"),
    { slug: "beeline-uz", name: "Beeline", category: "telecom" },
  ];

  it("порядок: платёжные системы, затем банки по числу отзывов", () => {
    const terms = sttKeyterms(companies, {
      limit: 10,
      popularity: new Map([
        ["kapitalbank", 12],
        ["hamkorbank", 3],
      ]),
    });
    expect(terms.slice(0, 4)).toEqual(["Click", "Payme", "Humo", "Uzcard"]);
    expect(terms[4]).toBe("Kapitalbank");
    expect(terms).toContain("Капитал");
    expect(terms.indexOf("Kapitalbank")).toBeLessThan(terms.indexOf("Hamkorbank"));
  });

  it("не превышает лимит Kotib", () => {
    const many = Array.from({ length: 60 }, (_, i) => bank(`bank-${i}`, `Bank ${i}`));
    expect(sttKeyterms(many)).toHaveLength(50);
    expect(sttKeyterms(many, { limit: 7 })).toHaveLength(7);
  });

  it("при тесном лимите имена важнее вариантов", () => {
    const terms = sttKeyterms(companies, { limit: 6 });
    expect(terms.slice(4)).toEqual(["Hamkorbank", "Хамкор"]);
  });

  it("не-банки идут после банков", () => {
    const terms = sttKeyterms(companies, { limit: 50 });
    expect(terms.indexOf("Beeline")).toBeGreaterThan(terms.indexOf("Tenge Bank"));
  });
});
