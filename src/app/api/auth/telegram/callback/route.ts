import { cookies } from "next/headers";
import { connection, NextResponse, type NextRequest } from "next/server";
import { track } from "@/server/analytics";
import { sessionSecret } from "@/server/auth/secret";
import { verifyPayload } from "@/server/auth/tokens";
import { exchangeCode, fetchJwks, verifyIdToken } from "@/server/auth/telegram-oidc";
import { memberById, signInByTelegram, startSession } from "@/server/cabinet/auth";
import { acceptWithTelegram } from "@/server/cabinet/invites";
import { findUserByTelegramId, normalizePhone, upsertTelegramLogin } from "@/server/identity";
import { startUserSession } from "@/server/users/auth";
import { localePath, OIDC_STATE_COOKIE, telegramLoginClient } from "@/server/users/telegram-login";

/** Возврат из Telegram: проверяем state, меняем код на id_token, входим тем же пользователем, что в боте. */
export async function GET(request: NextRequest) {
  await connection();
  const jar = await cookies();
  const saved = verifyPayload<{ s: string; v: string; n: string; l: string; k?: string; j?: string }>(
    "oidc",
    jar.get(OIDC_STATE_COOKIE)?.value,
    sessionSecret(),
  );
  jar.delete({ name: OIDC_STATE_COOKIE, path: "/api/auth/telegram" });
  const locale = saved?.l;
  // Сотрудник компании возвращается в кабинет, а не на /me: маршрут и
  // redirect_uri общие, разводит только вид входа из state-cookie.
  const cabinet = saved?.k === "cabinet";
  const back = (query: string) =>
    localePath(locale, cabinet ? `/cabinet/login${query}` : `/me${query}`);
  const fail = (reason: string) => {
    console.warn(`[auth] telegram login failed: ${reason}`);
    return NextResponse.redirect(back("?login=failed"));
  };

  const params = request.nextUrl.searchParams;
  const client = telegramLoginClient();
  if (!client) return NextResponse.redirect(back("?login=unavailable"));
  if (!saved || params.get("state") !== saved.s) return fail("state mismatch");
  const code = params.get("code");
  if (!code) return fail(params.get("error") ?? "no code");

  const idToken = await exchangeCode(client, code, saved.v);
  if (!idToken) return fail("token exchange");
  const claims = verifyIdToken(idToken, { clientId: client.clientId, nonce: saved.n, jwks: await fetchJwks() });
  if (!claims) return fail("id_token invalid");

  if (cabinet) return cabinetLogin(claims, saved.j, locale);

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

/**
 * Вход сотрудника компании. С токеном приглашения — первый вход: заводим
 * личный аккаунт и гасим ссылку. Без токена — обычный вход того, кого уже
 * пригласили; незнакомый Telegram в кабинет не пускаем.
 */
async function cabinetLogin(
  claims: { telegramId: number; name?: string },
  invite: string | undefined,
  locale: string | undefined,
): Promise<NextResponse> {
  const to = (path: string) => NextResponse.redirect(localePath(locale, path));
  if (invite) {
    const result = await acceptWithTelegram(invite, {
      telegramUserId: claims.telegramId,
      name: claims.name?.trim() || null,
    });
    if (!result.ok) {
      if (result.error === "telegramTaken") {
        // Этот Telegram уже чей-то аккаунт: пускаем в его кабинет, ссылка остаётся жива.
        const existing = await signInByTelegram(claims.telegramId);
        if (existing) return to("/cabinet");
      }
      return to(`/cabinet/join/${invite}?error=${result.error}`);
    }
    const member = await memberById(result.memberId);
    if (!member) return to(`/cabinet/join/${invite}?error=invite`);
    await startSession(member, "invite");
    return to("/cabinet");
  }
  const member = await signInByTelegram(claims.telegramId);
  return to(member ? "/cabinet" : "/cabinet/login?login=notfound");
}
