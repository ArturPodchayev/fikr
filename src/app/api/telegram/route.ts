import { after } from "next/server";
import { webhookCallback } from "grammy";
import { maybeDeliverScheduledAppeals } from "@/server/complaints/scheduled-appeal";
import { serverEnv } from "@/env";
import { getBot } from "@/server/bot";

// Распознавание голоса + классификация + запись в БД укладываются в ~15–30 с.
export const maxDuration = 60;

let handler: ((req: Request) => Promise<Response>) | undefined;

export async function POST(req: Request) {
  const env = serverEnv();
  if (!env.TELEGRAM_BOT_TOKEN) {
    return new Response("bot is not configured", { status: 503 });
  }

  // secretToken: grammY отклонит запросы без верного X-Telegram-Bot-Api-Secret-Token.
  handler ??= webhookCallback(getBot(), "std/http", {
    secretToken: env.TELEGRAM_WEBHOOK_SECRET,
    // По умолчанию grammY обрывает обработку через 10 с — голосовым этого мало.
    timeoutMilliseconds: 55_000,
    onTimeout: "return",
  });
  // Отложенные обращения в ЦБ — без cron, попутно с апдейтами бота (троттлинг внутри).
  after(maybeDeliverScheduledAppeals);
  return handler(req);
}
