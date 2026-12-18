import type { Api, RawApi } from "grammy";
import type { BotCommand } from "grammy/types";
import { BOT_LANGS, botT, type BotLang } from "./i18n";

/** Апдейты, которые бот принимает (webhook и long polling — одинаково). */
export const ALLOWED_UPDATES = ["message", "callback_query", "inline_query", "my_chat_member"] as const;

const COMMANDS = ["new", "my", "now", "help", "lang"] as const;

export function botCommands(lang: BotLang): BotCommand[] {
  const t = botT(lang);
  return COMMANDS.map((command) => ({ command, description: t(`commands.${command}`) }));
}

/**
 * Меню команд («/» и кнопка «Меню»): по умолчанию — узбекский,
 * для клиентов Telegram на русском — русский.
 */
export async function setupCommands(api: Api<RawApi>): Promise<void> {
  await api.setMyCommands(botCommands("uz"));
  for (const lang of BOT_LANGS) {
    await api.setMyCommands(botCommands(lang), { language_code: lang });
  }
  await api.setChatMenuButton({ menu_button: { type: "commands" } });
}

/** После смены языка в боте — меню команд этого чата на выбранном языке. */
export async function setChatCommands(api: Api<RawApi>, chatId: number, lang: BotLang): Promise<void> {
  await api.setMyCommands(botCommands(lang), { scope: { type: "chat", chat_id: chatId } });
}
