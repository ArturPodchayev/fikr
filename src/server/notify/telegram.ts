import "server-only";
import { Api, InlineKeyboard } from "grammy";
import { serverEnv } from "@/env";

/**
 * Отправка сообщений вне контекста апдейта (из кабинета, сервисов).
 * Только Bot API, без обработчиков — тот же токен, что у бота.
 */

let api: Api | null | undefined;

export function getTelegramApi(): Api | null {
  if (api === undefined) {
    const token = serverEnv().TELEGRAM_BOT_TOKEN;
    api = token ? new Api(token) : null;
  }
  return api;
}

/** Отправляет и проглатывает ошибки (пользователь заблокировал бота и т.п.). */
export async function safeSend(
  chatId: number,
  text: string,
  keyboard?: InlineKeyboard,
): Promise<boolean> {
  const tg = getTelegramApi();
  if (!tg) return false;
  try {
    await tg.sendMessage(chatId, text, {
      reply_markup: keyboard,
      link_preview_options: { is_disabled: true },
    });
    return true;
  } catch (error) {
    console.warn("[notify] telegram send failed", chatId, String(error));
    return false;
  }
}
