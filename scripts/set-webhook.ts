/**
 * Регистрирует webhook бота на прод-URL.
 *   npx tsx scripts/set-webhook.ts https://fikr.vercel.app
 * Токен и секрет берутся из .env.local.
 */
import { config } from "dotenv";

config({ path: ".env.local" });

async function main() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const baseUrl = process.argv[2] ?? process.env.NEXT_PUBLIC_APP_URL;

  if (!token) throw new Error("TELEGRAM_BOT_TOKEN не задан в .env.local");
  if (!secret) throw new Error("TELEGRAM_WEBHOOK_SECRET не задан в .env.local");
  if (!baseUrl?.startsWith("https://")) {
    throw new Error("Передайте https-URL деплоя первым аргументом");
  }

  const url = `${baseUrl.replace(/\/$/, "")}/api/telegram`;
  const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      url,
      secret_token: secret,
      allowed_updates: ["message", "callback_query", "my_chat_member"],
    }),
  });
  console.log(url, await res.json());
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
