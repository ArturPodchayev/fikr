import { describe, expect, it, vi } from "vitest";
import { decodeCallback } from "./callbacks";
import type { BotContext } from "./context";
import { newRequestId, replyWithRetry } from "./errors";
import { botT } from "./i18n";

describe("replyWithRetry", () => {
  it("answers with a human message, the request code and a retry button", async () => {
    const reply = vi.fn(async () => ({}));
    const answerCallbackQuery = vi.fn(async () => true);
    const ctx = {
      requestId: "abc123",
      from: { id: 1 },
      chat: { id: 1 },
      callbackQuery: { id: "q" },
      t: botT("ru"),
      reply,
      answerCallbackQuery,
    } as unknown as BotContext;
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await replyWithRetry(ctx, "publish", new Error("db down"));

    expect(answerCallbackQuery).toHaveBeenCalled();
    const [text, extra] = reply.mock.calls[0] as unknown as [string, { reply_markup: { inline_keyboard: { callback_data: string }[][] } }];
    expect(text).toContain("abc123");
    const button = extra.reply_markup.inline_keyboard[0]![0]!;
    expect(decodeCallback(button.callback_data)).toEqual({ kind: "retry" });
    expect(String(log.mock.calls[0]![0])).toContain("[bot abc123 tg:1] publish failed");
    log.mockRestore();
  });

  it("generates short request ids", () => {
    expect(newRequestId()).toMatch(/^[0-9a-z]{6}$/);
  });
});
