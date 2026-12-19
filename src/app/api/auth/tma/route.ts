import { connection, NextResponse, type NextRequest } from "next/server";
import { serverEnv } from "@/env";
import { track } from "@/server/analytics";
import { verifyInitData } from "@/server/auth/telegram-webapp";
import { findUserByTelegramId, upsertTelegramLogin } from "@/server/identity";
import { startUserSession } from "@/server/users/auth";

/** Mini App: initData с подписью бота → тот же пользователь, что в боте, и cookie-сессия. */
export async function POST(request: NextRequest) {
  await connection();
  const token = serverEnv().TELEGRAM_BOT_TOKEN;
  if (!token) return NextResponse.json({ ok: false }, { status: 503 });

  const body = (await request.json().catch(() => null)) as { initData?: unknown } | null;
  const verified = typeof body?.initData === "string" ? verifyInitData(body.initData, token) : null;
  if (!verified) return NextResponse.json({ ok: false }, { status: 401 });

  const tg = verified.user;
  const existing = await findUserByTelegramId(tg.id);
  const { user, isNew } = await upsertTelegramLogin({
    telegramId: tg.id,
    username: tg.username,
    firstName: tg.first_name,
    lastName: tg.last_name,
    // Uzbek-first: язык клиента Telegram не смотрим, меняется в настройках.
    lang: existing?.lang ?? "uz",
  });
  await startUserSession(user.id, { embedded: true });
  await track({
    name: isNew ? "signup" : "user_logged_in",
    userId: user.id,
    source: "tma",
    props: { via: "telegram_webapp" },
  });
  return NextResponse.json({ ok: true, lang: user.lang });
}
