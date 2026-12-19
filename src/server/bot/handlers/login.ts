import "server-only";
import { InlineKeyboard } from "grammy";
import { track } from "@/server/analytics";
import { signLoginToken } from "@/server/auth/login-link";
import { sessionSecret } from "@/server/auth/secret";
import { appUrl } from "@/lib/urls";
import type { BotContext } from "../context";
import { requireUser } from "./intake";

export const LOGIN_START_PAYLOAD = "login";

/**
 * `/login` и `t.me/<bot>?start=login`: одноразовая ссылка входа на сайт.
 * Нужна во встроенном браузере Telegram, где «Войти через Telegram» не срабатывает.
 * Только подтверждённому пользователю — иначе requireUser пришлёт кнопку контакта.
 */
export async function sendLoginLink(ctx: BotContext): Promise<void> {
  if (!(await requireUser(ctx))) return;
  const base = appUrl();
  if (!base.startsWith("https://")) {
    await ctx.reply(ctx.t("login.unavailable"));
    return;
  }
  const token = signLoginToken(ctx.user!.id, sessionSecret());
  await ctx.reply(ctx.t("login.lead"), {
    reply_markup: new InlineKeyboard().url(ctx.t("btn.loginSite"), `${base}/auth/bot?t=${token}`),
  });
  await track({ name: "login_link_sent", userId: ctx.user!.id, source: "bot" });
}
