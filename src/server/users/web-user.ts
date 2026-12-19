import "server-only";
import { serverEnv } from "@/env";
import { verifyInitData } from "@/server/auth/telegram-webapp";
import { findUserByTelegramId, type User } from "@/server/identity";
import { getCurrentUser } from "./auth";

/**
 * Пользователь запроса для сайта и Mini App: сначала cookie-сессия,
 * а если её нет (Telegram на iOS режет cookie во вложенном webview) —
 * подписанный ботом initData. Один и тот же аккаунт, что и в боте.
 */
export async function currentWebUser(initData?: string | null): Promise<User | null> {
  const fromCookie = await getCurrentUser();
  if (fromCookie) return fromCookie;
  if (typeof initData !== "string" || !initData) return null;

  const token = serverEnv().TELEGRAM_BOT_TOKEN;
  if (!token) return null;
  const verified = verifyInitData(initData, token);
  if (!verified) return null;
  return (await findUserByTelegramId(verified.user.id)) ?? null;
}
