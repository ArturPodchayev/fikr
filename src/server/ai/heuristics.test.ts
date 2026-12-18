import { describe, expect, it } from "vitest";
import type { Catalog } from "@/server/companies/match";
import { detectRiskFlags, heuristicClassification, parseAmountUzs, parseIncidentDate, validIncidentDate } from "./heuristics";

describe("parseAmountUzs", () => {
  it.each([
    ["Списали 1 500 000 сум без причины", 1_500_000],
    ["kartamdan 2 mln so'm yechildi", 2_000_000],
    ["потерял 1,5 млн", 1_500_000],
    ["500 ming so'm qaytarilmadi", 500_000],
    ["перевёл 250000 сум, а дошло 200000 сум", 250_000],
    ["жду 3 дня, заявка 45871", null],
    ["12.12.2026 в 14:30", null],
  ])("%s → %s", (text, expected) => {
    expect(parseAmountUzs(text)).toBe(expected);
  });
});

describe("detectRiskFlags", () => {
  it("detects fraud, regulator and churn in ru and uz", () => {
    expect(detectRiskFlags("Мошенники позвонили от имени банка")).toMatchObject({ fraud: true });
    expect(detectRiskFlags("Firibgarlar kodni so'rashdi")).toMatchObject({ fraud: true });
    expect(detectRiskFlags("Буду писать в ЦБ")).toMatchObject({ regulator: true });
    expect(detectRiskFlags("Markaziy bankka shikoyat qilaman")).toMatchObject({ regulator: true });
    expect(detectRiskFlags("Закрою счёт и уйду в другой банк")).toMatchObject({ churn: true });
    expect(detectRiskFlags("Обычная задержка перевода")).toEqual({ fraud: false, regulator: false, churn: false });
  });
});

describe("heuristicClassification", () => {
  const catalog: Catalog = {
    companies: [{ id: "1", slug: "tbc-bank", name: "TBC Bank", category: "bank", aliases: ["TBC"] }],
    topics: [],
  };

  it("combines company, amount, urgency and flags", () => {
    const c = heuristicClassification("TBC: мошенники списали 12 млн сум", catalog);
    expect(c).toMatchObject({
      companySlug: "tbc-bank",
      companyConfidence: 0.8,
      amountUzs: 12_000_000,
      urgency: "critical",
      topicSlug: "fraud",
      source: "heuristic",
    });
  });

  it("has zero confidence when no company is mentioned", () => {
    expect(heuristicClassification("не работает приложение", catalog).companyConfidence).toBe(0);
  });
});

describe("parseIncidentDate", () => {
  // 18.12.2026 12:00 по Ташкенту
  const now = new Date("2026-12-18T07:00:00Z");
  it.each([
    ["Вчера списали деньги", "2026-12-17"],
    ["bugun kartam bloklandi", "2026-12-18"],
    ["kecha pul yechildi", "2026-12-17"],
    ["позавчера не пришёл перевод", "2026-12-16"],
    ["12.12 перевёл деньги", "2026-12-12"],
    ["15.11.2026 открыл вклад", "2026-11-15"],
    ["25.12 оплатил", "2025-12-25"],
    ["31.12.2026 оплачу", null],
    ["карта не работает", null],
    ["заявка 45871 висит", null],
    ["списали 1.5 млн сум", null],
    ["30.02 перевёл", null],
  ])("%s → %s", (text, expected) => {
    expect(parseIncidentDate(text, now)).toBe(expected);
  });
});

describe("validIncidentDate", () => {
  const now = new Date("2026-12-18T07:00:00Z");
  it("keeps real past dates and drops garbage or future ones before saving", () => {
    expect(validIncidentDate("2026-12-17", now)).toBe("2026-12-17");
    expect(validIncidentDate("2026-12-18", now)).toBe("2026-12-18");
    expect(validIncidentDate("2026-12-19", now)).toBeNull();
    expect(validIncidentDate("2026-13-40", now)).toBeNull();
    expect(validIncidentDate("2026-02-30", now)).toBeNull();
    expect(validIncidentDate("17.12.2026", now)).toBeNull();
    expect(validIncidentDate(undefined, now)).toBeNull();
  });
});
