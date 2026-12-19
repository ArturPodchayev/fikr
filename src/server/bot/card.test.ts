import type { InlineKeyboard } from "grammy";
import { describe, expect, it } from "vitest";
import type { Catalog } from "@/server/companies/match";
import { formatIncidentDate, formatUzs, renderDraftCard } from "./card";
import { decodeCallback } from "./callbacks";
import {
  companyPicker,
  confirmKeyboard,
  publishedKeyboard,
  START_TOPICS,
  startTopicKeyboard,
} from "./keyboards";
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
        incidentDate: "2026-12-17",
        title: null,
        audience: "retail" as const,
        source: "llm" as const,
      },
    };
    const card = renderDraftCard(botT("ru"), "ru", draft, catalog);
    expect(card).toContain("🏦 <b>TBC Bank</b>");
    expect(card).toContain("📌 Блокировка карты");
    expect(card).toContain("💰 <b>2 000 000</b> сум");
    expect(card).toContain("📅 Когда: 17 декабря");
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

describe("formatIncidentDate", () => {
  const now = new Date("2026-12-18T07:00:00Z");
  it("omits the current year and keeps Uzbek Latin month names", () => {
    expect(formatIncidentDate("2026-12-17", "ru", now)).toBe("17 декабря");
    expect(formatIncidentDate("2026-12-17", "uz", now)).toBe("17-dekabr");
    expect(formatIncidentDate("2025-12-25", "ru", now)).toContain("2025");
  });
});

describe("keyboards", () => {
  const kinds = (kb: InlineKeyboard) =>
    kb.inline_keyboard.map((row) =>
      row.map((b) => ("callback_data" in b ? decodeCallback(b.callback_data)?.kind : undefined)),
    );

  it("confirm card: publish and edit on their own rows, then bank/topic", () => {
    const kb = confirmKeyboard(botT("ru"), "bank");
    expect(kinds(kb)).toEqual([["publish"], ["editText"], ["changeCompany", "changeTopic"]]);
    expect(kb.inline_keyboard[2]![0]!.text).toContain("банк");
  });

  it("company picker: at most three candidates plus «other»", () => {
    const companies = ["a", "b", "c", "d"].map((slug) => ({ slug, name: slug.toUpperCase() }));
    expect(kinds(companyPicker(companies, botT("ru")))).toEqual([
      ["pickCompany"], ["pickCompany"], ["pickCompany"], ["otherCompany"],
    ]);
  });

  it("after publishing: only «my complaints» and «new complaint»", () => {
    expect(kinds(publishedKeyboard(botT("uz")))).toEqual([["myComplaints", "newComplaint"]]);
  });
});

describe("first screen", () => {
  it("offers five topics, two per row, as a hint before the text", () => {
    const kb = startTopicKeyboard(botT("uz"));
    expect(kb.inline_keyboard.map((row) => row.length)).toEqual([2, 2, 1]);
    expect(START_TOPICS.map((t) => t.slug)).toEqual([
      "card_blocked",
      "transfer_failed",
      "app_bug",
      "loan",
      "other",
    ]);
    // Подписи — из словаря, не из кода.
    expect(kb.inline_keyboard[0]![0]!.text).toBe(botT("uz")("intake.start.card"));
  });
});
