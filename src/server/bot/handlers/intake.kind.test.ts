import { describe, expect, it, vi } from "vitest";
import { OFFER_VERSION } from "@/server/offer/document";
import { acceptOfferForUser } from "@/server/offer/consent";
import type { ComplaintFeatures } from "@/server/ai/complaint-kind";

vi.mock("@/server/identity", () => ({ setUserLang: vi.fn(async () => undefined) }));
vi.mock("../files", () => ({ downloadTelegramFile: vi.fn(), storeComplaintFile: vi.fn() }));
vi.mock("@/server/ai/screenshot", () => ({
  canReadScreenshots: () => false,
  readComplaintImage: async () => null,
}));
vi.mock("../background", () => ({
  runInBackground: async (_ctx: unknown, _label: string, task: () => Promise<void>) => task(),
}));
const recent = vi.hoisted(() => ({ counts: { hour: 0, day: 0 } }));
vi.mock("@/server/complaints/queries", () => ({ countRecentComplaints: async () => recent.counts }));
vi.mock("@/server/llm", () => ({ getLlm: () => null }));
vi.mock("@/server/analytics", () => ({ track: vi.fn(async () => undefined) }));
vi.mock("@/server/offer/consent", async () => {
  const actual = await vi.importActual<typeof import("@/server/offer/consent")>("@/server/offer/consent");
  return { ...actual, acceptOfferForUser: vi.fn(async () => undefined) };
});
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
const similar = vi.hoisted(() => ({ similarStats: vi.fn(async (): Promise<unknown> => null) }));
vi.mock("@/server/complaints/similar", async () => ({
  ...similar,
  worthShowing: (s: { total: number } | null) => Boolean(s && s.total >= 3),
}));
const features = vi.hoisted(() => ({ value: null as ComplaintFeatures | null, company: "hamkorbank" as string | null }));
vi.mock("@/server/ai/classify", () => ({
  classifyComplaint: async () => ({
    companySlug: features.company,
    companyConfidence: features.company ? 0.95 : 0,
    candidateSlugs: features.company ? [features.company] : [],
    topicSlug: "other",
    amountUzs: null,
    urgency: "normal",
    riskFlags: { fraud: false, regulator: false, churn: false },
    title: "Карта",
    features: features.value,
    source: "llm",
  }),
}));

const { handleText, onOfferAccept, onPublish } = await import("./intake");

const full: ComplaintFeatures = { hasCompany: true, hasEvent: true, hasWhen: true, hasAsk: true, personal: true };

function makeCtx(session: Record<string, unknown>) {
  const texts: string[] = [];
  const ctx = {
    user: { id: "u1", verifiedAt: new Date(), offerVersion: OFFER_VERSION },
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
  it.each([
    ["uz", "Aziz aka pulimni qaytarmadi, ikki oy bo'ldi"],
    ["ru", "Таксист Бахтиёр взял с меня 50 000 вместо 20 000"],
  ])("private person without a company (%s): refused, the company is not asked", async (_lang, text) => {
    // Модель частное лицо не заметила — ловит эвристика.
    features.value = { ...full, hasCompany: false, blocked: null };
    features.company = null;
    const session: Record<string, unknown> = { step: "awaiting_problem", langManual: true };
    const { ctx, texts } = makeCtx(session);
    try {
      await handleText(ctx as never, text);
    } finally {
      features.company = "hamkorbank";
    }
    expect(texts.at(-1)).toBe("intake.refuse.private_person");
    expect(texts).not.toContain("company.type");
    expect(texts).not.toContain("company.choose");
    expect(session.step).toBe("awaiting_problem");
    expect((session.draft as { text: string }).text).toBe(text);
  });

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

  it("no event even after the question — published as a signal, not a case", async () => {
    features.value = { ...full, hasEvent: false };
    const session: Record<string, unknown> = { step: "awaiting_problem", langManual: true };
    const { ctx, texts } = makeCtx(session);
    await handleText(ctx as never, "Hamkorbank juda yomon bank, hammasi yomon");
    expect(texts.at(-1)).toBe("intake.need.event");

    // Второй раз не отказываем и не переспрашиваем: карточка сразу говорит, что
    // это сигнал — без таймера ответа и без рейтинга компании.
    await handleText(ctx as never, "rostdan ham yomon");
    expect(texts.filter((t) => t === "intake.need.event")).toHaveLength(1);
    expect(session.step).toBe("confirm");
    expect(texts.at(-1)).toContain("card.kind.signal");
    expect((session.draft as { text: string }).text).toContain("yomon bank");

    create.createComplaint.mockResolvedValueOnce({
      id: "x",
      number: 11,
      piiMasked: false,
      kind: "signal",
      incident: { id: "i2", meToo: 1 },
    });
    await onPublish(ctx as never);
    expect(create.createComplaint).toHaveBeenCalledWith(expect.objectContaining({ kind: "signal" }));
    expect(texts.at(-1)).toBe("intake.publishedSignal:1");
  });

  it("no company after the question: asks for the company, keeps the draft", async () => {
    features.value = { ...full, hasCompany: false, hasEvent: false, blocked: null };
    features.company = null;
    const session: Record<string, unknown> = { step: "awaiting_problem", langManual: true };
    const { ctx, texts } = makeCtx(session);
    try {
      await handleText(ctx as never, "Hammasi yomon, ishlamayapti, pul yo'q");
      expect(texts.at(-1)).toBe("intake.need.event");
      await handleText(ctx as never, "shunchaki yomon");
    } finally {
      features.company = "hamkorbank";
    }
    // Публиковать нечего: компании нет. Просим её назвать, текст человека цел.
    expect(texts.at(-1)).toBe("company.type");
    expect(session.step).toBe("company_search");
    expect(create.createComplaint).not.toHaveBeenCalled();
    expect((session.draft as { text: string }).text).toContain("Hammasi yomon");
  });

  it("insults are refused at once; the next text replaces the draft", async () => {
    features.value = { ...full, blocked: "insult" };
    const session: Record<string, unknown> = { step: "awaiting_problem", langManual: true };
    const { ctx, texts } = makeCtx(session);
    await handleText(ctx as never, "Hamkorbank kartamni blokladi, ular ahmoqlar");
    expect(texts.at(-1)).toBe("intake.refuse.insult");
    expect(session.step).toBe("edit_text");

    features.value = full;
    await handleText(ctx as never, "Hamkorbank 17-dekabr kartamni blokladi, ochib berishsin");
    expect(session.step).toBe("confirm");
    expect((session.draft as { text: string }).text).not.toContain("ahmoq");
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

  it("after a case: «others had the same» only with 3+ similar complaints", async () => {
    features.value = full;
    const session: Record<string, unknown> = { step: "awaiting_problem", langManual: true };
    const { ctx, texts } = makeCtx(session);
    const publish = async (total: number) => {
      await handleText(ctx as never, "Hamkorbank 17-dekabr kartamni blokladi, ochib berishsin");
      create.createComplaint.mockResolvedValueOnce({ id: "x", number: 8, piiMasked: false, kind: "case", incident: null });
      similar.similarStats.mockResolvedValueOnce({
        companyName: "Hamkorbank",
        topicUz: "Karta bloklandi",
        topicRu: "Блокировка карты",
        total,
        resolved: 4,
        avgResolveMs: 2 * 86_400_000,
        helped: ["Bank kartani blokdan chiqardi"],
      });
      await onPublish(ctx as never);
    };

    await publish(2);
    expect(texts.at(-1)).toBe("intake.published");

    await publish(5);
    expect(texts.at(-1)).toContain("similar.title");
    expect(texts.at(-1)).toContain("• Bank kartani blokdan chiqardi");
  });

  it("6th complaint in an hour is not started, and publishing is refused over the limit", async () => {
    features.value = full;
    const session: Record<string, unknown> = { step: "awaiting_problem", langManual: true };
    const { ctx, texts } = makeCtx(session);
    recent.counts = { hour: 5, day: 5 };
    await handleText(ctx as never, "Hamkorbank 17-dekabr kartamni blokladi, ochib berishsin");
    expect(texts.at(-1)).toBe("limits.complaintsHour");
    expect(session.step).toBe("idle");

    recent.counts = { hour: 0, day: 0 };
    await handleText(ctx as never, "ochib berishsin iltimos");
    expect(session.step).toBe("confirm");
    recent.counts = { hour: 2, day: 15 };
    create.createComplaint.mockClear();
    await onPublish(ctx as never);
    expect(create.createComplaint).not.toHaveBeenCalled();
    expect(texts.at(-1)).toBe("limits.complaintsDay");
    expect(session.draft).toBeDefined();
    recent.counts = { hour: 0, day: 0 };
  });

  it("the answer to «when / what do you want» goes to fields, not into the text", async () => {
    features.value = { ...full, hasWhen: false, hasAsk: false };
    const session: Record<string, unknown> = { step: "awaiting_problem", langManual: true };
    const { ctx, texts } = makeCtx(session);
    const original = "Hamkorbank kartamni blokladi, nima qilishni bilmayman";
    await handleText(ctx as never, original);
    expect(texts.at(-1)).toBe("intake.need.when_or_ask");

    await handleText(ctx as never, "вчера, хочу чтобы разблокировали карту");
    const draft = session.draft as { text: string; ask: string; classification: { incidentDate: string } };
    expect(draft.text).toBe(original);
    expect(draft.ask).toContain("разблокировали карту");
    expect(draft.classification.incidentDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(session.step).toBe("confirm");

    create.createComplaint.mockResolvedValueOnce({ id: "x", number: 9, piiMasked: false, kind: "case", incident: null });
    await onPublish(ctx as never);
    expect(create.createComplaint).toHaveBeenCalledWith(
      expect.objectContaining({ rawText: original, ask: expect.stringContaining("разблокировали") }),
    );
  });
});

describe("согласие с офертой в боте", () => {
  it("без акцепта публикация не проходит, после галочки проходит", async () => {
    features.value = full;
    const session: Record<string, unknown> = { step: "awaiting_problem", langManual: true };
    const { ctx, texts } = makeCtx(session);
    // Оферту ещё не принимал: карточка несёт условие согласия.
    ctx.user.offerVersion = null as unknown as string;

    await handleText(ctx as never, "Hamkorbank 17-dekabr kartamni blokladi, ochib berishsin");
    expect(session.step).toBe("confirm");
    expect(texts.at(-1)).toContain("offer.consent");

    create.createComplaint.mockClear();
    await onPublish(ctx as never);
    expect(create.createComplaint).not.toHaveBeenCalled();
    expect(ctx.answerCallbackQuery).toHaveBeenCalledWith(
      expect.objectContaining({ text: "offer.required", show_alert: true }),
    );

    // Галочку нажали — акцепт записан, публикация идёт.
    await onOfferAccept(ctx as never);
    expect(acceptOfferForUser).toHaveBeenCalledWith("u1", "bot");
    expect(ctx.user.offerVersion).toBe(OFFER_VERSION);

    create.createComplaint.mockResolvedValueOnce({ id: "x", number: 11, piiMasked: false, kind: "case", incident: null });
    await onPublish(ctx as never);
    expect(create.createComplaint).toHaveBeenCalled();
  });
});
