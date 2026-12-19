import { describe, expect, it, vi } from "vitest";
import { botT } from "../i18n";

/**
 * Uzbek-first: первый /start — выбор языка на двух языках, и только потом
 * обычный старт. Deep-link (приглашение в кабинет, вход на сайт, «у меня тоже»)
 * ждёт выбора и доигрывается после него.
 */

const identity = vi.hoisted(() => ({
  setUserLang: vi.fn(async () => undefined),
  registerVerifiedTelegramUser: vi.fn(),
  telegramPhoneProvider: {},
  IdentityError: class extends Error {},
}));
vi.mock("@/server/identity", () => identity);
vi.mock("@/server/analytics", () => ({ track: vi.fn(async () => undefined) }));
vi.mock("../commands", () => ({ setChatCommands: vi.fn(async () => undefined) }));
const cabinet = vi.hoisted(() => ({
  CABINET_JOIN_PREFIX: "cab_",
  CABINET_START_PAYLOAD: "cabinet",
  handleCabinetJoin: vi.fn(async () => undefined),
  sendCabinetLink: vi.fn(async () => undefined),
}));
vi.mock("./cabinet", () => cabinet);
const login = vi.hoisted(() => ({
  LOGIN_START_PAYLOAD: "login",
  sendLoginLink: vi.fn(async () => undefined),
}));
vi.mock("./login", () => login);
vi.mock("./bind", () => ({ BIND_PREFIX: "bind_", handleBindStart: vi.fn(async () => undefined) }));
vi.mock("./now", () => ({ ME_TOO_START_PREFIX: "me2_", meTooFromStart: vi.fn(async () => false) }));
vi.mock("./pending", () => ({ resumePending: vi.fn(async () => false) }));
vi.mock("./intake", () => ({
  askProblem: vi.fn(async () => undefined),
  offerResume: vi.fn(async () => undefined),
  unfinishedDraft: () => null,
}));
vi.mock("./contact", () => ({ askContact: vi.fn(async () => undefined) }));

const { askLanguage, langChosen, onLanguageChosen, runStart } = await import("./onboarding");
const { askContact } = await import("./contact");

type Reply = { text: string; markup: Record<string, unknown> | undefined };

function makeCtx(over: Partial<Record<string, unknown>> = {}) {
  const replies: Reply[] = [];
  const ctx = {
    from: { id: 42, first_name: "Aziz", language_code: "ru" },
    chat: { id: 42, type: "private" },
    user: null as unknown,
    lang: "uz" as const,
    t: botT("uz"),
    session: { step: "idle" } as Record<string, unknown>,
    api: {},
    reply: vi.fn(async (text: string, extra?: { reply_markup?: unknown }) => {
      replies.push({ text, markup: extra?.reply_markup as Record<string, unknown> | undefined });
      return { chat: { id: 42 }, message_id: replies.length };
    }),
    answerCallbackQuery: vi.fn(async () => true),
    editMessageReplyMarkup: vi.fn(async () => true),
    ...over,
  };
  return { ctx, replies };
}

/** Кнопки выбора языка — именно inline-клавиатура с двумя вариантами. */
function languageButtons(reply: Reply | undefined): string[] {
  const rows = reply?.markup?.inline_keyboard as { text: string }[][] | undefined;
  return (rows ?? []).flat().map((b) => b.text);
}

describe("Uzbek-first onboarding", () => {
  it("asks for the language in both languages, whatever the Telegram client language is", async () => {
    const { ctx, replies } = makeCtx();
    expect(langChosen(ctx as never)).toBe(false);
    await askLanguage(ctx as never);
    expect(replies.at(-1)!.text).toBe("Tilni tanlang / Выберите язык");
    expect(languageButtons(replies.at(-1))).toEqual(["🇺🇿 O'zbekcha", "🇷🇺 Русский"]);
  });

  it.each(["uz", "ru"] as const)("after the choice (%s) the ordinary start goes on in that language", async (lang) => {
    const { ctx, replies } = makeCtx();
    ctx.session.step = "lang";
    ctx.session.startPayload = "";
    await onLanguageChosen(ctx as never, lang);

    expect(ctx.lang).toBe(lang);
    expect(ctx.session.lang).toBe(lang);
    expect(ctx.session.langManual).toBe(true);
    expect(ctx.session.startPayload).toBeUndefined();
    // Приветствие на выбранном языке, затем просьба о номере.
    expect(replies.at(-1)!.text).toBe(botT(lang)("welcome"));
    expect(askContact).toHaveBeenCalled();
  });

  it.each([
    ["cab_token", () => cabinet.handleCabinetJoin],
    ["cabinet", () => cabinet.sendCabinetLink],
    ["login", () => login.sendLoginLink],
  ])("a deep-link start (%s) survives the language question", async (payload, handler) => {
    handler().mockClear();
    const { ctx } = makeCtx();
    ctx.session.step = "lang";
    ctx.session.startPayload = payload;
    await onLanguageChosen(ctx as never, "ru");
    expect(handler()).toHaveBeenCalled();
    expect(ctx.lang).toBe("ru");
  });

  it("a user with an account counts as having chosen and keeps the profile language", () => {
    const { ctx } = makeCtx({ user: { id: "u1", lang: "ru" } });
    expect(langChosen(ctx as never)).toBe(true);
  });

  it("saves the choice in the profile, so the site and the Mini App speak it too", async () => {
    const { ctx } = makeCtx({ user: { id: "u1", verifiedAt: new Date() } });
    identity.setUserLang.mockClear();
    await onLanguageChosen(ctx as never, "ru");
    expect(identity.setUserLang).toHaveBeenCalledWith("u1", "ru");
  });

  it("forgets a stale payload when /lang comes in the middle of a review", async () => {
    login.sendLoginLink.mockClear();
    const { ctx } = makeCtx();
    ctx.session.step = "awaiting_problem";
    ctx.session.startPayload = "login";
    await onLanguageChosen(ctx as never, "ru");
    expect(login.sendLoginLink).not.toHaveBeenCalled();
    expect(ctx.session.startPayload).toBeUndefined();
  });

  it("runStart without a payload greets a newcomer", async () => {
    const { ctx, replies } = makeCtx();
    await runStart(ctx as never, "");
    expect(replies.at(-1)!.text).toBe(botT("uz")("welcome"));
  });
});
