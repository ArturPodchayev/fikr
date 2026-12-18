import { beforeEach, describe, expect, it, vi } from "vitest";

const files = vi.hoisted(() => ({
  downloadTelegramFile: vi.fn(async () => new Uint8Array([1, 2, 3])),
  storeComplaintFile: vi.fn(),
}));
vi.mock("../files", () => files);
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

const { handlePhoto } = await import("./intake");

function makeCtx(caption?: string) {
  const replies: string[] = [];
  const ctx = {
    user: { id: "u1", verifiedAt: new Date() },
    lang: "ru",
    t: (key: string) => key,
    session: { step: "idle" } as Record<string, unknown>,
    message: { photo: [{ file_id: "f", file_unique_id: "uniq" }], caption },
    api: {
      getFile: async () => ({ file_path: "photos/1.jpg" }),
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
});
