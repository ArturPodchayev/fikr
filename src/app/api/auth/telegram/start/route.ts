import { cookies } from "next/headers";
import { connection, NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/lib/next-path";
import { sessionSecret } from "@/server/auth/secret";
import { signPayload } from "@/server/auth/tokens";
import { authorizeUrl, randomToken } from "@/server/auth/telegram-oidc";
import {
  localePath,
  OIDC_STATE_COOKIE,
  OIDC_STATE_TTL_SECONDS,
  telegramLoginClient,
} from "@/server/users/telegram-login";

/**
 * Начало «Войти через Telegram»: state + PKCE + nonce в подписанной cookie,
 * редирект в Telegram. Тем же маршрутом (и тем же redirect_uri, зарегистрированным
 * в BotFather) входят и сотрудники компаний: `cabinet=1`, а при первом входе по
 * приглашению ещё и `invite=<token>` — куда вернуться, решает callback.
 * `next=<путь>` — страница, с которой человека завернули на вход.
 */
export async function GET(request: NextRequest) {
  await connection();
  const params = request.nextUrl.searchParams;
  const locale = params.get("locale") === "ru" ? "ru" : "uz";
  const cabinet = params.get("cabinet") === "1";
  const invite = (params.get("invite") ?? "").slice(0, 128);
  const next = safeNextPath(params.get("next"), "");
  const client = telegramLoginClient();
  if (!client) {
    return NextResponse.redirect(
      localePath(locale, cabinet ? "/cabinet/login?login=unavailable" : "/me?login=unavailable"),
    );
  }

  const state = randomToken(16);
  const verifier = randomToken(32);
  const nonce = randomToken(16);
  const expiresAt = Math.floor(Date.now() / 1000) + OIDC_STATE_TTL_SECONDS;
  (await cookies()).set(
    OIDC_STATE_COOKIE,
    signPayload(
      "oidc",
      { s: state, v: verifier, n: nonce, l: locale, ...(cabinet ? { k: "cabinet" as const } : {}), ...(invite ? { j: invite } : {}), ...(next ? { x: next } : {}) },
      expiresAt,
      sessionSecret(),
    ),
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
