import { beforeEach, describe, expect, it, vi } from "vitest";

const svc = vi.hoisted(() => ({
  recordResolution: vi.fn(async () => undefined),
  recordRating: vi.fn(async () => undefined),
  addAuthorClarification: vi.fn(async () => ({ companyName: "Hamkorbank", masked: true })),
}));
vi.mock("@/server/complaints/resolution", () => svc);
vi.mock("@/server/complaints/clarify", () => svc);
vi.mock("@/server/complaints/appeal", () => ({}));
vi.mock("@/server/complaints/scheduled-appeal", () => ({}));
vi.mock("./intake", () => ({ requireUser: async () => true }));

const { onResolve, onRate, handleClarification } = await import("./followup");
import { decodeCallback } from "../callbacks";
import { botT } from "../i18n";

const id = "3f2b8c1e-9a4d-4e6f-8b1a-2c3d4e5f6a7b";
const notify = "💬 Hamkorbank ответила на жалобу #7:\n\nРазблокировали\n\nПомогло?";

function makeCtx() {
  return {
    user: { id: "u1", verifiedAt: new Date() },
    lang: "ru",
    t: botT("ru"),
    session: { step: "idle" } as Record<string, unknown>,
    callbackQuery: { message: { text: notify } },
    answerCallbackQuery: vi.fn(async () => true),
    editMessageText: vi.fn(async () => true),
    editMessageReplyMarkup: vi.fn(async () => true),
    reply: vi.fn(async () => ({})),
  };
}

describe("«Помогло?»", () => {
  beforeEach(() => vi.clearAllMocks());

  it("yes → rating buttons in the same card", async () => {
    const ctx = makeCtx();
    await onResolve(ctx as never, id, true);
    expect(svc.recordResolution).toHaveBeenCalledWith(expect.objectContaining({ resolved: true }));
    const [text, extra] = ctx.editMessageText.mock.calls[0] as unknown as [string, { reply_markup: { inline_keyboard: { callback_data: string }[][] } }];
    expect(text.startsWith(notify)).toBe(true);
    expect(extra.reply_markup.inline_keyboard[0]).toHaveLength(5);
    expect(decodeCallback(extra.reply_markup.inline_keyboard[0]![4]!.callback_data)).toEqual({ kind: "rate", complaintId: id, rating: 5 });
    expect(ctx.reply).not.toHaveBeenCalled();
  });

  it("rating replaces the question line instead of adding a message", async () => {
    const ctx = makeCtx();
    ctx.callbackQuery.message.text = `${notify}\n\n${botT("ru")("response.rateAsk")}`;
    await onRate(ctx as never, id, 4);
    const [text] = ctx.editMessageText.mock.calls[0] as unknown as [string];
    expect(text).not.toContain(botT("ru")("response.rateAsk"));
    expect(text).toContain("⭐⭐⭐⭐ ");
  });

  it("no → waits for one phrase and sends it to the company", async () => {
    const ctx = makeCtx();
    await onResolve(ctx as never, id, false);
    expect(svc.recordResolution).toHaveBeenCalledWith(expect.objectContaining({ resolved: false }));
    expect(ctx.session).toMatchObject({ step: "clarify", clarifyComplaintId: id });

    await handleClarification(ctx as never, "Карту так и не разблокировали, звонил 8600 1234 5678 9012");
    expect(svc.addAuthorClarification).toHaveBeenCalledWith(
      expect.objectContaining({ complaintId: id, userId: "u1", source: "bot" }),
    );
    expect(ctx.session.step).toBe("idle");
    const [reply] = ctx.reply.mock.calls[0] as unknown as [string];
    expect(reply).toContain("Hamkorbank");
    expect(reply).toContain("🔒");
  });
});
