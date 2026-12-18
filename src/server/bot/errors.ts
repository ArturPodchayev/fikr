import { InlineKeyboard } from "grammy";
import { encodeCallback } from "./callbacks";
import type { BotContext } from "./context";
import { botT, guessLang } from "./i18n";

/** Короткий id апдейта: 6 символов, легко продиктовать в поддержку. */
export function newRequestId(): string {
  return Math.random().toString(36).slice(2, 8).padEnd(6, "0");
}

export function botLog(ctx: Partial<BotContext>, message: string, error?: unknown): void {
  const who = ctx.from ? ` tg:${ctx.from.id}` : "";
  console.error(`[bot ${ctx.requestId ?? "------"}${who}] ${message}`, error ?? "");
}

/**
 * Любой сбой — человеческое сообщение и кнопка «Попробовать ещё раз», а не тишина.
 * Сам ничего не бросает: падение отправки только логируется.
 */
export async function replyWithRetry(ctx: BotContext, label: string, error: unknown): Promise<void> {
  botLog(ctx, `${label} failed`, error);
  const t = ctx.t ?? botT(guessLang(ctx.from?.language_code));
  if (ctx.callbackQuery) await ctx.answerCallbackQuery().catch(() => undefined);
  if (!ctx.chat) return;
  await ctx
    .reply(t("error.retry", { code: ctx.requestId ?? "------" }), {
      reply_markup: new InlineKeyboard().text(t("btn.retry"), encodeCallback({ kind: "retry" })),
    })
    .catch((sendError) => botLog(ctx, "error reply failed", sendError));
}
