import { connection, NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/lib/next-path";
import { appUrl } from "@/lib/urls";
import { startSession } from "@/server/cabinet/auth";
import { consumeLoginLink } from "@/server/cabinet/login-links";
import { localePath } from "@/server/users/telegram-login";

/** Переход по ссылке-входу из письма: гасим ссылку и открываем кабинет. */
export async function GET(request: NextRequest) {
  await connection();
  const params = request.nextUrl.searchParams;
  const locale = params.get("locale") === "ru" ? "ru" : "uz";
  const member = await consumeLoginLink(params.get("t") ?? "");
  if (!member) return NextResponse.redirect(localePath(locale, "/cabinet/login?login=expired"));
  await startSession(member, "email");
  const next = safeNextPath(params.get("next"), "");
  return NextResponse.redirect(next ? new URL(next, appUrl()).toString() : localePath(locale, "/cabinet"));
}
