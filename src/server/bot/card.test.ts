import { describe, expect, it } from "vitest";
import type { Catalog } from "@/server/companies/match";
import { formatUzs, renderDraftCard } from "./card";
import { emptyDraft } from "./context";
import { botT } from "./i18n";

const catalog: Catalog = {
  companies: [{ id: "1", slug: "tbc-bank", name: "TBC Bank", category: "bank", aliases: [] }],
  topics: [{ id: 1, slug: "card_blocked", nameUz: "Karta bloklandi", nameRu: "Блокировка карты", category: "bank" }],
};

describe("renderDraftCard", () => {
  it("shows company, topic, amount, risks and the masked text", () => {
    const draft = {
      ...emptyDraft(),
      text: "Заблокировали карту 8600 1234 5678 9012, на ней 2 млн",
      companySlug: "tbc-bank",
      photos: [{ path: "p", mimeType: "image/jpeg" }],
      classification: {
        companySlug: "tbc-bank",
        companyConfidence: 0.9,
        candidateSlugs: ["tbc-bank"],
        topicSlug: "card_blocked",
        amountUzs: 2_000_000,
        urgency: "high" as const,
        riskFlags: { fraud: false, regulator: true, churn: false },
        title: null,
        source: "llm" as const,
      },
    };
    const card = renderDraftCard(botT("ru"), "ru", draft, catalog);
    expect(card).toContain("Компания: TBC Bank");
    expect(card).toContain("Тема: Блокировка карты");
    expect(card).toContain("Сумма: 2 000 000 сум");
    expect(card).toContain("⚠️ Срочно");
    expect(card).toContain("Признаки: обращение к регулятору");
    expect(card).toContain("📎 Фото: 1");
    expect(card).toContain("**** **** **** 9012");
    expect(card).not.toContain("8600 1234");
    expect(card).toContain("🔒");
  });

  it("marks an unknown company", () => {
    const card = renderDraftCard(botT("uz"), "uz", { ...emptyDraft(), text: "salom" }, catalog);
    expect(card).toContain("Kompaniya: aniqlanmadi");
  });
});

describe("formatUzs", () => {
  it("groups thousands with spaces", () => {
    expect(formatUzs(1500000)).toBe("1 500 000");
    expect(formatUzs(999)).toBe("999");
  });
});
