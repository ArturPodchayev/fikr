import { describe, expect, it, vi } from "vitest";
import { botT } from "../i18n";

/**
 * Путь нового пользователя: написал отзыв → получил кнопку «Поделиться номером»
 * → прислал контакт → отзыв продолжился сам. Нигде не отправляем «через /start».
 */

const identity = vi.hoisted(() => ({
  registerVerifiedTelegramUser: vi.fn(async () => ({
    user: { id: "u1", verifiedAt: new Date() },
    isNew: true,
  })),
  setUserLang: vi.fn(async () => undefined),
}));
vi.mock("@/server/identity", async () => {
  const real = await vi.importActual<typeof import("@/server/identity/telegram-phone")>(
    "@/server/identity/telegram-phone",
  );
  const types = await vi.importActual<typeof import("@/server/identity/types")>("@/server/identity/types");
  return { ...identity, telegramPhoneProvider: real.telegramPhoneProvider, IdentityError: types.IdentityError };
});
vi.mock("@/server/analytics", () => ({ track: vi.fn(async () => undefined) }));
vi.mock("../commands", () => ({ setChatCommands: vi.fn(async () => undefined), miniAppUrl: () => null }));
const intake = vi.hoisted(() => ({
  processComplaintText: vi.fn(async () => undefined),
  attachPhoto: vi.fn(async () => undefined),
  startVoice: vi.fn(async () => undefined),
  askProblem: vi.fn(async () => undefined),
  offerResume: vi.fn(async () => undefined),
  unfinishedDraft: () => null,
  requireUser: async () => true,
}));
vi.mock("./intake", () => intake);

const { handleContact, showMenu } = await import("./onboarding");
const { holdForVerification } = await import("./pending");

type Reply = { text: string; markup: Record<string, unknown> | undefined };

function makeCtx(message: Record<string, unknown>) {
  const replies: Reply[] = [];
  const ctx = {
    from: { id: 42, first_name: "Aziz", username: "aziz" },
    user: null as unknown,
    lang: "ru" as const,
    t: botT("ru"),
    chat: { id: 42, type: "private" },
    message,
    session: { step: "idle" } as Record<string, unknown>,
    api: { sendChatAction: async () => true },
    reply: vi.fn(async (text: string, extra?: { reply_markup?: unknown }) => {
      replies.push({ text, markup: extra?.reply_markup as Record<string, unknown> | undefined });
      return { chat: { id: 42 }, message_id: replies.length };
    }),
  };
  return { ctx, replies };
}

/** Кнопка «Поделиться номером» — именно reply-клавиатура с request_contact. */
function asksForContact(reply: Reply | undefined): boolean {
  const keyboard = reply?.markup?.keyboard as { text: string; request_contact?: boolean }[][] | undefined;
  return Boolean(keyboard?.[0]?.[0]?.request_contact);
}

describe("new user: contact button instead of «use /start»", () => {
  it("saves the review as a draft and asks for the number with a button", async () => {
    const text = "Kapitalbank kartamni sababsiz blokladi, uch kundan beri javob yo'q";
    const { ctx, replies } = makeCtx({ text });
    await holdForVerification(ctx as never);

    expect(asksForContact(replies.at(-1))).toBe(true);
    expect(replies.at(-1)!.text).not.toContain("/start");
    // Текст узбекский — просьбу о номере отдаём на том же языке.
    expect(replies.at(-1)!.text).toContain(botT("uz")("contactWhy"));
    expect(ctx.session.pending).toEqual({ text });
  });

  it.each([
    ["ru", "📋 Мои отзывы"],
    ["uz", "📋 Mening fikrlarim"],
  ])("a menu button (%s) also brings the contact button and is not kept as a review", async (_lang, label) => {
    const { ctx, replies } = makeCtx({ text: label });
    await holdForVerification(ctx as never);
    expect(asksForContact(replies.at(-1))).toBe(true);
    expect(ctx.session.pending).toBeUndefined();
  });

  it("an unverified user never sees the main menu", async () => {
    const { ctx, replies } = makeCtx({ text: "/help" });
    await showMenu(ctx as never);
    expect(asksForContact(replies.at(-1))).toBe(true);
  });

  it("someone else's contact is not accepted and the button comes back", async () => {
    const { ctx, replies } = makeCtx({});
    await handleContact(ctx as never, { user_id: 777, phone_number: "+998901234567" });
    expect(identity.registerVerifiedTelegramUser).not.toHaveBeenCalled();
    expect(replies.at(-1)!.text).toBe(botT("ru")("contactNotOwn"));
    expect(asksForContact(replies.at(-1))).toBe(true);
  });

  it("own contact: written to the database, then the saved review goes on by itself", async () => {
    const text = "Uzum Bank pulni qaytarmadi, 500 000 so'm";
    const { ctx, replies } = makeCtx({ text });
    await holdForVerification(ctx as never);
    expect(ctx.session.pending).toEqual({ text });

    await handleContact(ctx as never, { user_id: 42, phone_number: "901234567" });

    expect(identity.registerVerifiedTelegramUser).toHaveBeenCalledWith(
      expect.objectContaining({ telegramId: 42 }),
      expect.objectContaining({ provider: "telegram_phone", subject: "+998901234567" }),
    );
    expect(replies.at(-1)!.text).toContain("Aziz");
    expect(intake.processComplaintText).toHaveBeenCalledWith(ctx, text);
    expect(ctx.session.pending).toBeUndefined();
  });
});
