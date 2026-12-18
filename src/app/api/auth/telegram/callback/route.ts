import { cookies } from "next/headers";
import { connection, NextResponse, type NextRequest } from "next/server";
import { track } from "@/server/analytics";
import { sessionSecret } from "@/server/auth/secret";
import { verifyPayload } from "@/server/auth/tokens";
import { exchangeCode, fetchJwks, verifyIdToken } from "@/server/auth/telegram-oidc";
import { findUserByTelegramId, normalizePhone, upsertTelegramLogin } from "@/server/identity";
import { startUserSession } from "@/server/users/auth";
import { localePath, OIDC_STATE_COOKIE, telegramLoginClient } from "@/server/users/telegram-login";

/** Возврат из Telegram: проверяем state, меняем код на id_token, входим тем же пользователем, что в боте. */
export async function GET(request: NextRequest) {
  await connection();
  const jar = await cookies();
  const saved = verifyPayload<{ s: string; v: string; n: string; l: string }>(
    "oidc",
    jar.get(OIDC_STATE_COOKIE)?.value,
    sessionSecret(),
  );
  jar.delete({ name: OIDC_STATE_COOKIE, path: "/api/auth/telegram" });
  const locale = saved?.l;
  const fail = (reason: string) => {
    console.warn(`[auth] telegram login failed: ${reason}`);
    return NextResponse.redirect(localePath(locale, "/me?login=failed"));
  };

  const params = request.nextUrl.searchParams;
  const client = telegramLoginClient();
  if (!client) return NextResponse.redirect(localePath(locale, "/me?login=unavailable"));
  if (!saved || params.get("state") !== saved.s) return fail("state mismatch");
  const code = params.get("code");
  if (!code) return fail(params.get("error") ?? "no code");

  const idToken = await exchangeCode(client, code, saved.v);
  if (!idToken) return fail("token exchange");
  const claims = verifyIdToken(idToken, { clientId: client.clientId, nonce: saved.n, jwks: await fetchJwks() });
  if (!claims) return fail("id_token invalid");

  const existing = await findUserByTelegramId(claims.telegramId);
  const [firstName, ...rest] = (claims.name ?? "").split(" ");
  const phone = claims.phone ? normalizePhone(claims.phone) : null;
  const { user, isNew } = await upsertTelegramLogin(
    {
      telegramId: claims.telegramId,
      username: claims.username,
      firstName: firstName || undefined,
      lastName: rest.join(" ") || undefined,
      lang: existing?.lang ?? (locale === "ru" ? "ru" : "uz"),
    },
    phone ? { phone, provider: "telegram_oidc", payload: { sub: claims.sub } } : undefined,
  );
  await startUserSession(user.id);
  await track({
    name: isNew ? "signup" : "user_logged_in",
    userId: user.id,
    source: "web",
    props: { via: "telegram_oidc", phone_shared: Boolean(phone) },
  });
  return NextResponse.redirect(localePath(locale, "/me"));
}
