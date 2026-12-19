import "server-only";
import type { BotContext } from "../context";
import { contactKeyboard } from "../keyboards";

/** Просьба подтвердить номер. saved — уже держим присланную жалобу и продолжим после контакта. */
export async function askContact(ctx: BotContext, saved = false): Promise<void> {
  ctx.session.step = "contact";
  const lead = saved ? ctx.t("pendingSaved") : ctx.t("askContact");
  await ctx.reply(`${lead}\n\n${ctx.t("contactWhy")}`, { reply_markup: contactKeyboard(ctx.t) });
}
