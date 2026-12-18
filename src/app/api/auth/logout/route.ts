import { connection, NextResponse, type NextRequest } from "next/server";
import { endUserSession } from "@/server/users/auth";
import { localePath } from "@/server/users/telegram-login";

/** Выход с сайта (форма POST, чтобы чужая ссылка не разлогинивала). */
export async function POST(request: NextRequest) {
  await connection();
  const form = await request.formData();
  await endUserSession();
  // 303: после POST браузер переходит GET-ом.
  return NextResponse.redirect(localePath(String(form.get("locale") ?? ""), "/me"), 303);
}
