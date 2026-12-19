import { connection, NextResponse, type NextRequest } from "next/server";
import { track } from "@/server/analytics";
import { consumeLoginToken, verifyLoginToken } from "@/server/auth/login-link";
import { sessionSecret } from "@/server/auth/secret";
import { getUserById } from "@/server/identity";
import { startUserSession } from "@/server/users/auth";
import { appUrl } from "@/lib/urls";

/**
 * Вход по одноразовой ссылке из бота: во встроенном браузере Telegram
 * «Войти через Telegram» (OIDC) не работает, поэтому бот присылает /auth/bot?t=…
 * Ставим ту же cookie-сессию, что и OIDC, и уводим на /me (или на next=).
 */
function safeNext(raw: string | null): string {
  // Только свой путь: «//evil.com» и абсолютные ссылки не пускаем.
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/me";
  return raw;
}

export async function GET(request: NextRequest) {
  await connection();
  const params = request.nextUrl.searchParams;
  const next = safeNext(params.get("next"));
  const fail = (reason: string) => {
    console.warn(`[auth] bot login failed: ${reason}`);
    return NextResponse.redirect(new URL("/me?login=failed", appUrl()));
  };

  const token = verifyLoginToken(params.get("t") ?? undefined, sessionSecret());
  if (!token) return fail("bad or expired token");
  if (!(await consumeLoginToken(token))) return fail("token already used");
  const user = await getUserById(token.userId);
  if (!user?.verifiedAt) return fail("user not verified");

  await startUserSession(user.id);
  await track({ name: "user_logged_in", userId: user.id, source: "web", props: { via: "bot_link" } });
  return NextResponse.redirect(new URL(next, appUrl()));
}
