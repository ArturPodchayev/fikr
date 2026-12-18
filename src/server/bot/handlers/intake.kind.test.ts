import { describe, expect, it, vi } from "vitest";
import type { ComplaintFeatures } from "@/server/ai/complaint-kind";

vi.mock("@/server/identity", () => ({ setUserLang: vi.fn(async () => undefined) }));
vi.mock("../files", () => ({ downloadTelegramFile: vi.fn(), storeComplaintFile: vi.fn() }));
vi.mock("@/server/ai/screenshot", () => ({
  canReadScreenshots: () => false,
  extractScreenshotText: async () => null,
}));
vi.mock("../background", () => ({
  runInBackground: async (_ctx: unknown, _label: string, task: () => Promise<void>) => task(),
}));
vi.mock("@/server/analytics", () => ({ track: vi.fn(async () => undefined) }));
vi.mock("@/server/stt", () => ({ getSpeechToText: () => null }));
const create = vi.hoisted(() => ({ createComplaint: vi.fn() }));
vi.mock("@/server/complaints/create", () => create);
vi.mock("@/server/companies/catalog", () => ({
  getCatalog: async () => ({
    companies: [{ id: "c1", slug: "hamkorbank", name: "Hamkorbank", category: "bank", aliases: [] }],
    topics: [{ id: 1, slug: "other", nameRu: "Другое", nameUz: "Boshqa", category: null }],
  }),
  searchCompanies: () => [],
}));
const features = vi.hoisted(() => ({ value: null as ComplaintFeatures | null }));
vi.mock("@/server/ai/classify", () => ({
  classifyComplaint: async () => ({
    companySlug: "hamkorbank",
    companyConfidence: 0.95,
    candidateSlugs: ["hamkorbank"],
    topicSlug: "other",
    amountUzs: null,
    urgency: "normal",
    riskFlags: { fraud: false, regulator: false, churn: false },
    title: "Карта",
    features: features.value,
    source: "llm",
  }),
}));

const { handleText, onPublish } = await import("./intake");

const full: ComplaintFeatures = { hasCompany: true, hasEvent: true, hasWhen: true, hasAsk: true, personal: true };

function makeCtx(session: Record<string, unknown>) {
  const texts: string[] = [];
  const ctx = {
    user: { id: "u1", verifiedAt: new Date() },
    lang: "ru",
    t: (key: string, values?: Record<string, unknown>) => (values?.count ? `${key}:${values.count}` : key),
    session,
    chat: { id: 1 },
    callbackQuery: { message: { chat: { id: 1 }, message_id: 9 } },
    api: {
      sendChatAction: async () => true,
      editMessageText: vi.fn(async (_c: number, _m: number, text: string) => {
        texts.push(text);
        return true;
      }),
    },
    answerCallbackQuery: vi.fn(async () => true),
    editMessageReplyMarkup: vi.fn(async () => true),
    reply: vi.fn(async (text: string) => {
      texts.push(text);
      return { chat: { id: 1 }, message_id: texts.length };
    }),
  };
  return { ctx, texts };
}

describe("complaint kind in the bot", () => {
  it("asks once about the missing part, then shows the card", async () => {
    features.value = { ...full, hasWhen: false, hasAsk: false };
    const session: Record<string, unknown> = { step: "awaiting_problem", langManual: true };
    const { ctx, texts } = makeCtx(session);

    await handleText(ctx as never, "Hamkorbank kartamni blokladi, nima qilishni bilmayman");
    expect(texts.at(-1)).toBe("intake.need.when_or_ask");
    expect(session.step).toBe("awaiting_problem");

    // Ответ не помог классификатору — второй раз не переспрашиваем.
    await handleText(ctx as never, "ну вот так");
    expect(texts.filter((t) => t === "intake.need.when_or_ask")).toHaveLength(1);
    expect(session.step).toBe("confirm");
  });

  it("a complete case goes straight to the card", async () => {
    features.value = full;
    const session: Record<string, unknown> = { step: "awaiting_problem", langManual: true };
    const { ctx, texts } = makeCtx(session);
    await handleText(ctx as never, "Hamkorbank 17-dekabr kartamni blokladi, ochib berishsin");
    expect(texts.some((t) => t.startsWith("intake.need"))).toBe(false);
    expect(session.step).toBe("confirm");
  });

  it("an outage is published as a signal with the me-too count", async () => {
    features.value = { ...full, personal: false, hasWhen: false, hasAsk: false };
    const session: Record<string, unknown> = { step: "awaiting_problem", langManual: true };
    const { ctx, texts } = makeCtx(session);
    await handleText(ctx as never, "Hamkorbank ilovasi ishlamayapti, hech kimda ochilmayapti");
    expect(session.step).toBe("confirm");

    create.createComplaint.mockResolvedValueOnce({
      id: "x",
      number: 7,
      piiMasked: false,
      kind: "signal",
      incident: { id: "i1", meToo: 4 },
    });
    await onPublish(ctx as never);
    expect(create.createComplaint).toHaveBeenCalledWith(expect.objectContaining({ kind: "signal" }));
    expect(texts.at(-1)).toBe("intake.publishedSignal:4");
  });
});
