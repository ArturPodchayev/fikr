import "server-only";
import { setUserLang } from "@/server/identity";
import type { BotContext } from "../context";
import { botT } from "../i18n";
import { detectTextLang } from "../lang-detect";

/**
 * Отвечаем на языке, на котором человек пишет жалобу. Язык, выбранный вручную
 * (/lang или кнопка), не перебиваем.
 */
export async function adoptTextLang(ctx: BotContext, text: string): Promise<void> {
  if (ctx.session.langManual) return;
  const lang = detectTextLang(text);
  if (!lang || lang === ctx.lang) return;
  ctx.lang = lang;
  ctx.t = botT(lang);
  ctx.session.lang = lang;
  if (ctx.user) await setUserLang(ctx.user.id, lang).catch(() => undefined);
}
