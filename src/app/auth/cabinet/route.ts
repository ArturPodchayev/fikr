import { connection, NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/lib/next-path";
import { appUrl } from "@/lib/urls";
import { startSession } from "@/server/cabinet/auth";
import { consumeLoginLink } from "@/server/cabinet/login-links";
import { localePath } from "@/server/users/telegram-login";

/**
 * Вход сотрудника по одноразовой ссылке из бота: во встроенном браузере
 * Telegram «Войти через Telegram» (OIDC) мёртв, поэтому бот сам опознаёт
 * сотрудника по Telegram-id и присылает /auth/cabinet?t=… Ставим ту же
 * cookie-сессию, что и остальные входы, и открываем кабинет.
 */
export async function GET(request: NextRequest) {
  await connection();
  const params = request.nextUrl.searchParams;
  const locale = params.get("locale") === "ru" ? "ru" : "uz";
  const member = await consumeLoginLink(params.get("t") ?? "");
  if (!member) return NextResponse.redirect(localePath(locale, "/cabinet/login?login=expired"));
  await startSession(member, "telegram");
  const next = safeNextPath(params.get("next"), "");
  return NextResponse.redirect(next ? new URL(next, appUrl()).toString() : localePath(locale, "/cabinet"));
}
