import "server-only";
import { randomUUID } from "node:crypto";
import { lt, sql } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { signPayload, verifyPayload } from "./tokens";

/**
 * Одноразовая ссылка входа на сайт из бота: в Telegram-браузере OIDC не работает,
 * поэтому бот присылает кнопку со ссылкой /auth/bot?t=<токен>.
 * Токен подписан SESSION_SECRET, живёт 10 минут и срабатывает ровно один раз
 * (jti в таблице login_tokens).
 */

export const LOGIN_TOKEN_TTL_SECONDS = 10 * 60;
const PURPOSE = "botlogin";

export interface LoginToken {
  userId: string;
  jti: string;
}

export function signLoginToken(
  userId: string,
  secret: string,
  now: Date = new Date(),
  jti: string = randomUUID(),
): string {
  const expiresAt = Math.floor(now.getTime() / 1000) + LOGIN_TOKEN_TTL_SECONDS;
  return signPayload(PURPOSE, { u: userId, j: jti }, expiresAt, secret);
}

/** Подпись и срок. Одноразовость проверяется отдельно — она требует БД. */
export function verifyLoginToken(
  token: string | undefined,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): LoginToken | null {
  const payload = verifyPayload<{ u?: unknown; j?: unknown }>(PURPOSE, token, secret, nowSeconds);
  if (!payload || typeof payload.u !== "string" || typeof payload.j !== "string") return null;
  return { userId: payload.u, jti: payload.j };
}

/** true — токен использован впервые; false — он уже сработал раньше. */
export async function consumeLoginToken(token: LoginToken, now: Date = new Date()): Promise<boolean> {
  const db = getDb();
  // Отработавшие записи храним до истечения срока — дольше они не нужны.
  await db
    .delete(schema.loginTokens)
    .where(lt(schema.loginTokens.expiresAt, new Date(now.getTime() - LOGIN_TOKEN_TTL_SECONDS * 1000)))
    .catch(() => undefined);
  const inserted = await db
    .insert(schema.loginTokens)
    .values({
      jti: token.jti,
      userId: token.userId,
      expiresAt: new Date(now.getTime() + LOGIN_TOKEN_TTL_SECONDS * 1000),
    })
    .onConflictDoNothing({ target: schema.loginTokens.jti })
    .returning({ jti: sql<string>`${schema.loginTokens.jti}` });
  return inserted.length > 0;
}
