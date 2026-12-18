import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { sessionSecret } from "@/server/auth/secret";
import { signUserSession, USER_SESSION_TTL_SECONDS, verifyUserSession } from "@/server/auth/tokens";
import { getUserById, type User } from "@/server/identity";

/**
 * Сессия пользователя сайта и Mini App: подписанная httpOnly cookie с id пользователя
 * (того же, что в боте). Mini App открывается во вложенном webview/iframe Telegram,
 * поэтому там cookie — SameSite=None; Secure.
 */
export const USER_COOKIE = "fikr_user";

export async function startUserSession(userId: string, opts: { embedded?: boolean } = {}): Promise<void> {
  const expiresAt = Math.floor(Date.now() / 1000) + USER_SESSION_TTL_SECONDS;
  const secure = process.env.NODE_ENV === "production" || Boolean(opts.embedded);
  (await cookies()).set(USER_COOKIE, signUserSession(userId, expiresAt, sessionSecret()), {
    httpOnly: true,
    secure,
    sameSite: opts.embedded ? "none" : "lax",
    path: "/",
    maxAge: USER_SESSION_TTL_SECONDS,
  });
}

export async function endUserSession(): Promise<void> {
  (await cookies()).delete(USER_COOKIE);
}

/** Текущий пользователь (кэш на запрос). Пользователя могли удалить — сверяемся с БД. */
export const getCurrentUser = cache(async (): Promise<User | null> => {
  const userId = verifyUserSession((await cookies()).get(USER_COOKIE)?.value, sessionSecret());
  if (!userId) return null;
  return (await getUserById(userId)) ?? null;
});
