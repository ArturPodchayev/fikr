import { connection, NextResponse, type NextRequest } from "next/server";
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
  return NextResponse.redirect(localePath(locale, "/cabinet"));
}
