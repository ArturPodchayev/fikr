import { beforeEach, describe, expect, it, vi } from "vitest";

const intake = vi.hoisted(() => ({
  attachPhoto: vi.fn(async () => undefined),
  processComplaintText: vi.fn(async () => undefined),
  startVoice: vi.fn(async () => undefined),
}));
const contact = vi.hoisted(() => ({ askContact: vi.fn(async () => undefined) }));
vi.mock("@/server/identity", () => ({ setUserLang: vi.fn(async () => undefined) }));
vi.mock("./intake", () => intake);
vi.mock("./contact", () => contact);

const { holdForVerification, isComplaintText, resumePending } = await import("./pending");

function ctxWith(message: Record<string, unknown>) {
  return { message, session: { step: "idle" } as Record<string, unknown> };
}

describe("pending complaint before verification", () => {
  beforeEach(() => vi.clearAllMocks());

  it("keeps the complaint text, asks for the contact, then continues with it", async () => {
    const ctx = ctxWith({ text: "Kapitalbank kartamni sababsiz blokladi, 3 kundan beri javob yo'q" });
    await holdForVerification(ctx as never);
    expect(contact.askContact).toHaveBeenCalledWith(ctx, true);
    expect(ctx.session.pending).toEqual({ text: ctx.message.text });

    expect(await resumePending(ctx as never)).toBe(true);
    expect(intake.processComplaintText).toHaveBeenCalledWith(ctx, ctx.message.text);
    expect(ctx.session.pending).toBeUndefined();
  });

  it("does not save a typed phone number, a command or a menu button", async () => {
    const ctx = ctxWith({ text: "+998 90 123 45 67" });
    await holdForVerification(ctx as never);
    expect(contact.askContact).toHaveBeenCalledWith(ctx, false);
    expect(ctx.session.pending).toBeUndefined();
    expect(isComplaintText("/my")).toBe(false);
    expect(isComplaintText("📋 Мои отзывы")).toBe(false);
    expect(isComplaintText("📋 Mening fikrlarim")).toBe(false);
  });

  it("keeps even a short message — nothing a person wrote is lost", async () => {
    const ctx = ctxWith({ text: "Карта не работает" });
    await holdForVerification(ctx as never);
    expect(contact.askContact).toHaveBeenCalledWith(ctx, true);
    expect(ctx.session.pending).toEqual({ text: "Карта не работает" });
  });

  it("keeps a voice message and a photo with its caption", async () => {
    const ctx = ctxWith({
      photo: [{ file_id: "small", file_unique_id: "s" }, { file_id: "big", file_unique_id: "b" }],
      caption: "Банкомат НБУ не выдал деньги, а списал 500 000",
    });
    await holdForVerification(ctx as never);
    ctx.message = { voice: { file_id: "v", file_unique_id: "vu", duration: 12 } };
    await holdForVerification(ctx as never);

    await resumePending(ctx as never);
    expect(intake.attachPhoto).toHaveBeenCalledWith(ctx, { file_id: "big", file_unique_id: "b" }, { quiet: true });
    expect(intake.startVoice).toHaveBeenCalledWith(ctx, expect.objectContaining({ file_id: "v", duration: 12 }));
    // Голос сам запустит разбор; подпись к фото ждёт в черновике, транскрипт допишется к ней.
    expect(intake.processComplaintText).not.toHaveBeenCalled();
    expect((ctx.session.draft as { text: string }).text).toBe("Банкомат НБУ не выдал деньги, а списал 500 000");
  });
});
