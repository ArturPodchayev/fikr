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
    expect(card).toContain("🏦 <b>TBC Bank</b>");
    expect(card).toContain("📌 Блокировка карты");
    expect(card).toContain("💰 <b>2 000 000</b> сум");
    expect(card).toContain("🟠 Срочность: высокая");
    expect(card).toContain("⚠️ обращение к регулятору");
    expect(card).toContain("📎 Фото: 1");
    expect(card).toContain("**** **** **** 9012");
    expect(card).not.toContain("8600 1234");
    expect(card).toContain("🔒");
  });

  it("marks an unknown company", () => {
    const card = renderDraftCard(botT("uz"), "uz", { ...emptyDraft(), text: "salom" }, catalog);
    expect(card).toContain("🏢 <b>Kompaniya aniqlanmadi</b>");
  });

  it("escapes HTML in the complaint text", () => {
    const card = renderDraftCard(botT("ru"), "ru", { ...emptyDraft(), text: "<b>не жирный</b> & <script>" }, catalog);
    expect(card).toContain("&lt;b&gt;не жирный&lt;/b&gt; &amp; &lt;script&gt;");
  });
});

describe("formatUzs", () => {
  it("groups thousands with spaces", () => {
    expect(formatUzs(1500000)).toBe("1 500 000");
    expect(formatUzs(999)).toBe("999");
  });
});
