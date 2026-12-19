import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { clientEnv, serverEnv } from "@/env";
import { getDb, isDbConfigured } from "@/server/db";
import { ableConfig } from "@/server/identity/able-id";

async function checkDb(): Promise<"ok" | "not_configured" | "error"> {
  if (!isDbConfigured()) return "not_configured";
  try {
    await getDb().execute(sql`select 1`);
    return "ok";
  } catch (error) {
    console.error("[health] db check failed", error);
    return "error";
  }
}

export async function GET() {
  await connection(); // всегда динамически, без пререндера

  const env = serverEnv();
  const db = await checkDb();
  const able = ableConfig();

  return Response.json(
    {
      ok: db !== "error",
      db,
      bot: Boolean(env.TELEGRAM_BOT_TOKEN),
      analytics: Boolean(env.POSTHOG_API_KEY),
      // Распознавание речи: есть ключ Kotib — голос принимаем, нет — кнопки нет.
      stt: Boolean(env.KOTIB_API_KEY),
      // Диагностика Able ID: только признаки «ключ задан», без значений.
      able: {
        enabled: Boolean(able),
        mode: env.ABLEID_MODE ?? null,
        projectId: Boolean(env.ABLEID_PROJECT_ID),
        secret: Boolean(env.ABLEID_SECRET),
        session: Boolean(env.SESSION_SECRET),
        appUrlHttps: clientEnv.NEXT_PUBLIC_APP_URL?.startsWith("https://") ?? false,
        backend: able?.env ?? null,
        // Исходящий прокси (обход блокировки Able по IP Vercel): только факт настройки.
        proxy: Boolean(able?.proxyToken),
        host: able ? new URL(able.baseUrl).host : null,
      },
      commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "local",
    },
    { status: db === "error" ? 503 : 200 },
  );
}
