import { webhookCallback } from "grammy";
import { serverEnv } from "@/env";
import { getBot } from "@/server/bot";

let handler: ((req: Request) => Promise<Response>) | undefined;

export async function POST(req: Request) {
  const env = serverEnv();
  if (!env.TELEGRAM_BOT_TOKEN) {
    return new Response("bot is not configured", { status: 503 });
  }

  // secretToken: grammY отклонит запросы без верного X-Telegram-Bot-Api-Secret-Token.
  handler ??= webhookCallback(getBot(), "std/http", {
    secretToken: env.TELEGRAM_WEBHOOK_SECRET,
  });
  return handler(req);
}
