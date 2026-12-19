import { describe, expect, it, vi, beforeEach } from "vitest";

/**
 * Вход сотрудника в кабинет через бота — единственный рабочий путь во
 * встроенном браузере Telegram, поэтому проверяем его отдельно.
 */

const member = {
  id: "m1",
  companyId: "co1",
  companyName: "TBC Bank",
  role: "owner" as const,
};

const auth = vi.hoisted(() => ({ memberById: vi.fn(), memberByTelegram: vi.fn() }));
const invites = vi.hoisted(() => ({ acceptWithTelegram: vi.fn() }));
const links = vi.hoisted(() => ({ issueLoginToken: vi.fn(async () => "tok") }));

vi.mock("@/server/cabinet/auth", () => auth);
vi.mock("@/server/cabinet/invites", () => invites);
vi.mock("@/server/cabinet/login-links", () => ({
  ...links,
  LINK_TTL_MINUTES: 30,
  botLoginUrl: (token: string) => `https://www.fikrhaq.uz/auth/cabinet?t=${token}`,
}));
vi.mock("@/lib/urls", () => ({ appUrl: () => "https://www.fikrhaq.uz" }));
vi.mock("@/server/analytics", () => ({ track: vi.fn(async () => undefined) }));

const { handleCabinetJoin, sendCabinetLink, CABINET_JOIN_PREFIX } = await import("./cabinet");
const { botT } = await import("../i18n");

function makeCtx() {
  const replies: { text: string; url?: string }[] = [];
  const ctx = {
    from: { id: 42, first_name: "Ботир" },
    chat: { id: 42 },
    lang: "ru" as const,
    t: botT("ru"),
    reply: vi.fn(async (text: string, extra?: { reply_markup?: { inline_keyboard: { url?: string }[][] } }) => {
      replies.push({ text, url: extra?.reply_markup?.inline_keyboard[0]?.[0]?.url });
      return { message_id: 1 };
    }),
  };
  // Хендлеры принимают настоящий BotContext; в тесте хватает этих полей.
  return { ctx: ctx as unknown as Parameters<typeof sendCabinetLink>[0], replies };
}

beforeEach(() => {
  vi.clearAllMocks();
  links.issueLoginToken.mockResolvedValue("tok");
});

describe("вход в кабинет через бота", () => {
  it("приглашение принимается этим Telegram и сразу даёт ссылку-вход", async () => {
    invites.acceptWithTelegram.mockResolvedValue({ ok: true, memberId: "m1", companyId: "co1" });
    auth.memberById.mockResolvedValue(member);
    const { ctx, replies } = makeCtx();

    await handleCabinetJoin(ctx, `${CABINET_JOIN_PREFIX}abc123`);

    expect(invites.acceptWithTelegram).toHaveBeenCalledWith("abc123", {
      telegramUserId: 42,
      name: "Ботир",
    });
    expect(replies[0]?.text).toContain("TBC Bank");
    expect(replies[0]?.url).toBe("https://www.fikrhaq.uz/auth/cabinet?t=tok");
  });

  it("этот Telegram уже в кабинете — пускаем, приглашение не тратим", async () => {
    invites.acceptWithTelegram.mockResolvedValue({ ok: false, error: "telegramTaken" });
    auth.memberByTelegram.mockResolvedValue(member);
    const { ctx, replies } = makeCtx();

    await handleCabinetJoin(ctx, `${CABINET_JOIN_PREFIX}abc123`);

    expect(replies[0]?.url).toBe("https://www.fikrhaq.uz/auth/cabinet?t=tok");
    expect(auth.memberById).not.toHaveBeenCalled();
  });

  it("просроченное приглашение — ссылку не выписываем", async () => {
    invites.acceptWithTelegram.mockResolvedValue({ ok: false, error: "invite" });
    auth.memberByTelegram.mockResolvedValue(null);
    const { ctx, replies } = makeCtx();

    await handleCabinetJoin(ctx, `${CABINET_JOIN_PREFIX}abc123`);

    expect(links.issueLoginToken).not.toHaveBeenCalled();
    expect(replies[0]?.text).toContain("недействительна");
    expect(replies[0]?.url).toBeUndefined();
  });

  it("чужой Telegram без приглашения в кабинет не попадает", async () => {
    auth.memberByTelegram.mockResolvedValue(null);
    const { ctx, replies } = makeCtx();

    await sendCabinetLink(ctx);

    expect(links.issueLoginToken).not.toHaveBeenCalled();
    expect(replies[0]?.text).toContain("не заведён в кабинете");
  });

  it("сотрудник, которого уже пригласили, получает ссылку", async () => {
    auth.memberByTelegram.mockResolvedValue(member);
    const { ctx, replies } = makeCtx();

    await sendCabinetLink(ctx);

    expect(links.issueLoginToken).toHaveBeenCalledWith("m1");
    expect(replies[0]?.url).toBe("https://www.fikrhaq.uz/auth/cabinet?t=tok");
  });
});
