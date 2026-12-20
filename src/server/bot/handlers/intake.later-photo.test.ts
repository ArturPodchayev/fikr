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

const later = vi.hoisted(() => ({ attachLaterPhoto: vi.fn(async (): Promise<string> => "ok") }));
vi.mock("@/server/complaints/later-photo", async () => {
  const actual = await vi.importActual<typeof import("@/server/complaints/later-photo")>(
    "@/server/complaints/later-photo",
  );
  return {
    pendingPhotoFor: actual.pendingPhotoFor,
    attachLaterPhoto: later.attachLaterPhoto,
    openComplaintKeyboard: () => undefined,
  };
});

const { handlePhoto } = await import("./intake");
const { pendingPhotoFor, PHOTO_LATER_TTL_MS } = await vi.importActual<typeof import("@/server/complaints/later-photo")>(
  "@/server/complaints/later-photo",
);

function makeCtx(photoFor?: { complaintId: string; number: number; at: number }) {
  const texts: string[] = [];
  const ctx = {
    user: { id: "u1", verifiedAt: new Date() },
    lang: "ru",
    t: (key: string) => key,
    session: { step: "idle", photoFor } as Record<string, unknown>,
    message: { photo: [{ file_id: "f", file_unique_id: "uniq" }] },
    chat: { id: 1 },
    api: {
      getFile: async () => ({ file_path: "photos/1.jpg" }),
      editMessageText: vi.fn(async (_c: number, _m: number, text: string) => {
        texts.push(text);
        return true;
      }),
      sendChatAction: async () => true,
      deleteMessage: async () => true,
    },
    replyWithChatAction: async () => true,
    reply: vi.fn(async (text: string) => {
      texts.push(text);
      return { chat: { id: 1 }, message_id: texts.length };
    }),
  };
  return { ctx, texts };
}

describe("скриншот к отзыву из Mini App (iPhone)", () => {
  beforeEach(() => {
    later.attachLaterPhoto.mockReset();
    files.storeComplaintFile.mockReset();
  });

  it("прикрепляет снимок к опубликованному отзыву, а не к новому черновику", async () => {
    later.attachLaterPhoto.mockResolvedValue("ok");
    const { ctx, texts } = makeCtx({ complaintId: "cmp1", number: 66, at: Date.now() });
    await handlePhoto(ctx as never);

    expect(later.attachLaterPhoto).toHaveBeenCalledWith({ complaintId: "cmp1", userId: "u1", bytes: expect.any(Uint8Array) });
    expect(texts).toContain("photoLater.attached");
    expect(ctx.session.photoFor).toBeUndefined();
    expect(ctx.session.draft).toBeUndefined();
  });

  it("не документ — просит другой снимок к тому же отзыву", async () => {
    later.attachLaterPhoto.mockResolvedValue("rejected");
    const { ctx, texts } = makeCtx({ complaintId: "cmp1", number: 66, at: Date.now() });
    await handlePhoto(ctx as never);

    expect(texts).toContain("photoLater.rejected");
    expect((ctx.session.photoFor as { complaintId: string }).complaintId).toBe("cmp1");
  });

  it("после срока ожидания снимок идёт в обычный черновик", async () => {
    files.storeComplaintFile.mockResolvedValue({ path: "complaints/u1/x.jpg", mimeType: "image/jpeg" });
    const { ctx } = makeCtx({ complaintId: "cmp1", number: 66, at: Date.now() - PHOTO_LATER_TTL_MS - 1 });
    await handlePhoto(ctx as never);

    expect(later.attachLaterPhoto).not.toHaveBeenCalled();
    expect((ctx.session.draft as { photos: unknown[] }).photos).toHaveLength(1);
  });

  it("pendingPhotoFor учитывает срок", () => {
    const now = 1_000_000_000;
    expect(pendingPhotoFor({ photoFor: { complaintId: "a", number: 1, at: now } }, now + 1000)?.complaintId).toBe("a");
    expect(pendingPhotoFor({ photoFor: { complaintId: "a", number: 1, at: now } }, now + PHOTO_LATER_TTL_MS + 1)).toBeNull();
    expect(pendingPhotoFor({}, now)).toBeNull();
  });
});
