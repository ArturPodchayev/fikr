import { beforeEach, describe, expect, it, vi } from "vitest";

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
// Факты и координаты ПДн читает evidence.ts поверх того же ответа модели.
vi.mock("@/server/ai/evidence", () => ({
  readEvidence: async () => {
    const reading = (await vision.readComplaintImage()) as { relevant: boolean; text: string | null } | null;
    return reading ? { ...reading, facts: { amount: null, currency: null, date: null, company: null }, pii: [] } : null;
  },
  hasFacts: () => false,
  piiRects: () => [],
}));
vi.mock("@/server/images/redact", () => ({ redactImage: async () => null }));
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
const blocked = vi.hoisted(() => ({ value: null as null | "ad", hasWhen: true }));
vi.mock("@/server/ai/classify", () => ({
  classifyComplaint: async () => ({
    features: { hasCompany: true, hasEvent: true, hasWhen: blocked.hasWhen, hasAsk: blocked.hasWhen, personal: true, blocked: blocked.value },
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

const { handlePhoto } = await import("./intake");

function makeCtx(caption?: string) {
  const replies: string[] = [];
  const ctx = {
    user: { id: "u1", verifiedAt: new Date() },
    lang: "ru",
    t: (key: string) => key,
    session: { step: "idle" } as Record<string, unknown>,
    message: { photo: [{ file_id: "f", file_unique_id: "uniq" }], caption },
    chat: { id: 1 },
    api: {
      getFile: async () => ({ file_path: "photos/1.jpg" }),
      editMessageText: vi.fn(async (_c: number, _m: number, _text: string, _extra?: unknown) => true),
      sendChatAction: async () => true,
      deleteMessage: async () => true,
    },
    replyWithChatAction: async () => true,
    reply: vi.fn(async (text: string) => {
      replies.push(text);
      return { chat: { id: 1 }, message_id: replies.length };
    }),
  };
  return { ctx, replies };
}

describe("handlePhoto", () => {
  beforeEach(() => {
    files.storeComplaintFile.mockReset();
    vision.canReadScreenshots.mockReturnValue(false);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("keeps the complaint going when the upload fails and there is a caption", async () => {
    files.storeComplaintFile.mockImplementation(async () => {
      throw new Error("400 Bucket not found");
    });
    const { ctx, replies } = makeCtx("Хамкорбанк заблокировал карту без причины, третий день жду");
    await handlePhoto(ctx as never);

    expect(replies).toContain("intake.photoFailed");
    expect(replies).not.toContain("error.generic");
    expect(ctx.session.step).toBe("confirm");
    expect((ctx.session.draft as { photos: unknown[] }).photos).toHaveLength(0);
  });

  it("asks for the text when the upload fails without a caption", async () => {
    files.storeComplaintFile.mockImplementation(async () => {
      throw new Error("boom");
    });
    const { ctx, replies } = makeCtx();
    await handlePhoto(ctx as never);

    expect(replies).toEqual(["intake.photoFailed", "intake.ask"]);
    expect(ctx.session.step).toBe("awaiting_problem");
  });

  it("attaches the photo when the upload works", async () => {
    files.storeComplaintFile.mockResolvedValue({ path: "complaints/u1/x.jpg", mimeType: "image/jpeg" });
    const { ctx, replies } = makeCtx();
    await handlePhoto(ctx as never);

    expect(replies).toEqual(["intake.photoAdded"]);
    expect((ctx.session.draft as { photos: unknown[] }).photos).toHaveLength(1);
  });

  it("reads a screenshot without a caption and goes straight to the card", async () => {
    files.storeComplaintFile.mockResolvedValue({ path: "complaints/u1/x.jpg", mimeType: "image/jpeg" });
    vision.canReadScreenshots.mockReturnValue(true);
    vision.readComplaintImage.mockResolvedValue({ relevant: true, text: "Hamkorbank: karta bloklandi, 2 mln so'm yechildi" });
    const { ctx, replies } = makeCtx();
    await handlePhoto(ctx as never);

    expect(replies[0]).toBe("intake.readingScreenshot");
    expect(ctx.session.step).toBe("confirm");
    expect((ctx.session.draft as { text: string }).text).toContain("karta bloklandi");
  });

  it("just attaches the screenshot when there is no readable text", async () => {
    files.storeComplaintFile.mockResolvedValue({ path: "complaints/u1/x.jpg", mimeType: "image/jpeg" });
    vision.canReadScreenshots.mockReturnValue(true);
    vision.readComplaintImage.mockResolvedValue({ relevant: true, text: null });
    const { ctx } = makeCtx();
    await handlePhoto(ctx as never);

    expect(ctx.session.step).toBe("awaiting_problem");
    expect(ctx.api.editMessageText).toHaveBeenLastCalledWith(1, 1, "intake.photoAdded", expect.anything());
  });

  it("a meme or a selfie is not attached; the caption is handled as usual", async () => {
    files.storeComplaintFile.mockResolvedValue({ path: "complaints/u1/x.jpg", mimeType: "image/jpeg" });
    vision.canReadScreenshots.mockReturnValue(true);
    vision.readComplaintImage.mockResolvedValue({ relevant: false, text: null });
    const { ctx } = makeCtx("Хамкорбанк заблокировал карту без причины, третий день жду");
    await handlePhoto(ctx as never);

    expect(files.storeComplaintFile).not.toHaveBeenCalled();
    expect(ctx.api.editMessageText).toHaveBeenCalledWith(1, 1, "intake.photoRejected", expect.anything());
    expect(ctx.session.step).toBe("confirm");
    expect((ctx.session.draft as { photos: unknown[] }).photos).toHaveLength(0);
  });

  it("a rejected photo without a caption: one line, then we wait for the text", async () => {
    vision.canReadScreenshots.mockReturnValue(true);
    vision.readComplaintImage.mockResolvedValue({ relevant: false, text: null });
    const { ctx, replies } = makeCtx();
    await handlePhoto(ctx as never);

    expect(files.storeComplaintFile).not.toHaveBeenCalled();
    expect(replies).toEqual(["intake.readingScreenshot"]);
    expect(ctx.api.editMessageText).toHaveBeenLastCalledWith(1, 1, "intake.photoRejected", expect.anything());
    expect(ctx.session.step).toBe("awaiting_problem");
  });

  it("text read from a screenshot is never refused as an ad", async () => {
    files.storeComplaintFile.mockResolvedValue({ path: "complaints/u1/x.jpg", mimeType: "image/jpeg" });
    vision.canReadScreenshots.mockReturnValue(true);
    vision.readComplaintImage.mockResolvedValue({ relevant: true, text: "Hamkorbank: aksiya! Kredit 0%. Karta bloklandi" });
    blocked.value = "ad";
    const { ctx } = makeCtx();
    await handlePhoto(ctx as never);
    blocked.value = null;

    expect(ctx.session.step).toBe("confirm");
  });

  it("the «not a receipt» line comes BEFORE the clarifying question; nothing is stored", async () => {
    vision.canReadScreenshots.mockReturnValue(true);
    vision.readComplaintImage.mockResolvedValue({ relevant: false, text: null });
    blocked.hasWhen = false;
    const { ctx } = makeCtx("Hamkorbank kartamni blokladi");
    ctx.session.langManual = true;
    const log: string[] = [];
    ctx.reply.mockImplementation(async (text: string) => {
      log.push(`send ${text}`);
      return { chat: { id: 1 }, message_id: log.length };
    });
    ctx.api.editMessageText.mockImplementation(async (_c: number, _m: number, text: string) => {
      log.push(`edit ${text}`);
      return true;
    });
    await handlePhoto(ctx as never);
    blocked.hasWhen = true;

    const rejected = log.indexOf("edit intake.photoRejected");
    const question = log.findIndex((l) => l.endsWith("intake.need.when_or_ask"));
    expect(rejected).toBeGreaterThanOrEqual(0);
    expect(question).toBeGreaterThan(rejected);
    expect(files.storeComplaintFile).not.toHaveBeenCalled();
    expect((ctx.session.draft as { photos: unknown[] }).photos).toHaveLength(0);
  });
});
