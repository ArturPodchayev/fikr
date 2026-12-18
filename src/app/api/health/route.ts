import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { serverEnv } from "@/env";
import { getDb, isDbConfigured } from "@/server/db";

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

  return Response.json(
    {
      ok: db !== "error",
      db,
      bot: Boolean(env.TELEGRAM_BOT_TOKEN),
      analytics: Boolean(env.POSTHOG_API_KEY),
      commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "local",
    },
    { status: db === "error" ? 503 : 200 },
  );
}
