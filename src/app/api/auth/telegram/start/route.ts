import { cookies } from "next/headers";
import { connection, NextResponse, type NextRequest } from "next/server";
import { sessionSecret } from "@/server/auth/secret";
import { signPayload } from "@/server/auth/tokens";
import { authorizeUrl, randomToken } from "@/server/auth/telegram-oidc";
import {
  localePath,
  OIDC_STATE_COOKIE,
  OIDC_STATE_TTL_SECONDS,
  telegramLoginClient,
} from "@/server/users/telegram-login";

/** Начало «Войти через Telegram»: state + PKCE + nonce в подписанной cookie, редирект в Telegram. */
export async function GET(request: NextRequest) {
  await connection();
  const locale = request.nextUrl.searchParams.get("locale") === "ru" ? "ru" : "uz";
  const client = telegramLoginClient();
  if (!client) return NextResponse.redirect(localePath(locale, "/me?login=unavailable"));

  const state = randomToken(16);
  const verifier = randomToken(32);
  const nonce = randomToken(16);
  const expiresAt = Math.floor(Date.now() / 1000) + OIDC_STATE_TTL_SECONDS;
  (await cookies()).set(
    OIDC_STATE_COOKIE,
    signPayload("oidc", { s: state, v: verifier, n: nonce, l: locale }, expiresAt, sessionSecret()),
    {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/api/auth/telegram",
      maxAge: OIDC_STATE_TTL_SECONDS,
    },
  );
  return NextResponse.redirect(authorizeUrl(client, { state, verifier, nonce }));
}
