import { describe, expect, it, vi } from "vitest";

const files = vi.hoisted(() => ({
  downloadTelegramFile: vi.fn(async () => new Uint8Array([1, 2, 3])),
  storeComplaintFile: vi.fn(),
}));
vi.mock("@/server/identity", () => ({ setUserLang: vi.fn(async () => undefined) }));
vi.mock("../files", () => files);
const vision = vi.hoisted(() => ({
  canReadScreenshots: vi.fn(() => false),
  readComplaintImage: vi.fn(async (): Promise<unknown> => null),
}));
vi.mock("@/server/ai/screenshot", () => vision);
// Фон в тестах — сразу, без after() и записи сессии в Postgres.
vi.mock("../background", () => ({
  runInBackground: async (_ctx: unknown, _label: string, task: () => Promise<void>) => task(),
}));
vi.mock("@/server/complaints/queries", () => ({ countRecentComplaints: async () => ({ hour: 0, day: 0 }) }));
vi.mock("@/server/analytics", () => ({ track: vi.fn(async () => undefined) }));
vi.mock("@/server/stt", () => ({ getSpeechToText: () => null }));
vi.mock("@/server/complaints/create", () => ({ createComplaint: vi.fn() }));
vi.mock("@/server/companies/catalog", () => ({
  getCatalog: async () => ({
    companies: [{ id: "c1", slug: "hamkorbank", name: "Hamkorbank", category: "bank", aliases: [] }],
    topics: [{ id: 1, slug: "other", nameRu: "Другое", nameUz: "Boshqa", category: null }],
  }),
  searchCompanies: () => [],
}));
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
    source: "llm",
  }),
}));

const { askProblem, handleText, onRestartDraft, onResumeDraft } = await import("./intake");
import { decodeCallback } from "../callbacks";
import { emptyDraft } from "../context";

function makeCtx(session: Record<string, unknown>) {
  const replies: { text: string; extra?: { reply_markup?: { inline_keyboard: { callback_data: string }[][] } } }[] = [];
  const ctx = {
    user: { id: "u1", verifiedAt: new Date() },
    lang: "ru",
    t: (key: string) => key,
    session,
    chat: { id: 1 },
    api: { sendChatAction: async () => true, editMessageText: vi.fn(async () => true) },
    answerCallbackQuery: vi.fn(async () => true),
    editMessageReplyMarkup: vi.fn(async () => true),
    reply: vi.fn(async (text: string, extra?: never) => {
      replies.push({ text, extra });
      return { chat: { id: 1 }, message_id: replies.length };
    }),
  };
  return { ctx, replies };
}

const oldDraft = () => ({
  ...emptyDraft(),
  text: "Hamkorbank kartamni blokladi, uch kundan beri javob yo'q",
  createdAt: Date.now() - 2 * 60 * 60_000,
  touchedAt: Date.now() - 2 * 60 * 60_000,
});

describe("unfinished draft", () => {
  it("«new complaint» offers to continue or start over", async () => {
    const { ctx, replies } = makeCtx({ step: "confirm", draft: oldDraft() });
    await askProblem(ctx as never);
    expect(replies[0]!.text).toBe("intake.resumeOffer");
    const kinds = replies[0]!.extra!.reply_markup!.inline_keyboard[0]!.map((b) => decodeCallback(b.callback_data)?.kind);
    expect(kinds).toEqual(["resumeDraft", "restartDraft"]);
  });

  it("new text after a pause is held, and «start over» uses it", async () => {
    const session: Record<string, unknown> = { step: "confirm", draft: oldDraft() };
    const { ctx, replies } = makeCtx(session);
    const fresh = "Hamkorbank перевод на 500 000 сум не дошёл уже второй день";
    await handleText(ctx as never, fresh);
    expect(replies.map((r) => r.text)).toEqual(["intake.resumeOffer"]);
    expect(session.queuedText).toBe(fresh);

    await onRestartDraft(ctx as never);
    expect(session.queuedText).toBeUndefined();
    expect((session.draft as { text: string }).text).toBe(fresh);
    expect(session.step).toBe("confirm");
  });

  it("«continue» brings back the card of the old draft", async () => {
    const session: Record<string, unknown> = { step: "idle", draft: oldDraft() };
    const { ctx } = makeCtx(session);
    await onResumeDraft(ctx as never);
    expect(session.step).toBe("confirm");
    expect((session.draft as { text: string }).text).toContain("blokladi");
  });

  it("a fresh draft keeps collecting text without asking", async () => {
    const session: Record<string, unknown> = {
      step: "confirm",
      draft: { ...oldDraft(), createdAt: Date.now(), touchedAt: Date.now() },
    };
    const { ctx, replies } = makeCtx(session);
    await handleText(ctx as never, "ещё звонил в поддержку дважды, не помогли");
    expect(replies.map((r) => r.text)).not.toContain("intake.resumeOffer");
    expect((session.draft as { text: string }).text).toContain("звонил в поддержку");
  });

  it("/new over a fresh draft waits for a button: typed text is held, not searched or merged", async () => {
    const draft = { ...oldDraft(), createdAt: Date.now(), touchedAt: Date.now() };
    const session: Record<string, unknown> = { step: "company_search", draft };
    const { ctx, replies } = makeCtx(session);
    await askProblem(ctx as never);
    expect(replies.map((r) => r.text)).toEqual(["intake.resumeOffer"]);
    expect(session.step).toBe("resume_offer");

    await handleText(ctx as never, "Uzum");
    expect(replies.map((r) => r.text)).toEqual(["intake.resumeOffer", "intake.resumeOffer"]);
    expect(session.queuedText).toBe("Uzum");
    expect((session.draft as { text: string }).text).not.toContain("Uzum");

    await onResumeDraft(ctx as never);
    expect(session.queuedText).toBeUndefined();
    expect(session.step).toBe("confirm");
    expect((session.draft as { text: string }).text).toContain("blokladi");
  });
});
