import type { Api, RawApi } from "grammy";
import type { BotCommand } from "grammy/types";
import { BOT_LANGS, botT, type BotLang } from "./i18n";

/** Апдейты, которые бот принимает (webhook и long polling — одинаково). */
export const ALLOWED_UPDATES = ["message", "callback_query", "inline_query", "my_chat_member"] as const;

const COMMANDS = ["new", "my", "now", "app", "login", "offer", "help", "lang"] as const;

/** Текст кнопки меню (одна на всех: у кнопки меню нет языковых вариантов). */
/** Кнопка меню одна на всех пользователей — поэтому нейтральная, без языка. */
export const MENU_BUTTON_TEXT = "fikrhaq";

/** Mini App: только https (Telegram не открывает http и localhost). */
export function miniAppUrl(baseUrl: string | undefined): string | null {
  const base = baseUrl?.replace(/\/$/, "");
  return base?.startsWith("https://") ? `${base}/tma` : null;
}

export function botCommands(lang: BotLang): BotCommand[] {
  const t = botT(lang);
  return COMMANDS.map((command) => ({ command, description: t(`commands.${command}`) }));
}

/**
 * Меню команд («/»): по умолчанию — узбекский, для клиентов Telegram на русском — русский.
 * Кнопка меню — Web App «Открыть fikrhaq» (/tma), если передан https-URL деплоя; иначе — команды.
 */
export async function setupCommands(api: Api<RawApi>, baseUrl?: string): Promise<void> {
  await api.setMyCommands(botCommands("uz"));
  for (const lang of BOT_LANGS) {
    await api.setMyCommands(botCommands(lang), { language_code: lang });
  }
  const url = miniAppUrl(baseUrl);
  await api.setChatMenuButton({
    menu_button: url ? { type: "web_app", text: MENU_BUTTON_TEXT, web_app: { url } } : { type: "commands" },
  });
}

/** После смены языка в боте — меню команд этого чата на выбранном языке. */
export async function setChatCommands(api: Api<RawApi>, chatId: number, lang: BotLang): Promise<void> {
  await api.setMyCommands(botCommands(lang), { scope: { type: "chat", chat_id: chatId } });
}
