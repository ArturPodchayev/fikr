import "server-only";
import { serverEnv } from "@/env";

let warned = false;

/**
 * Секрет подписи сессий кабинета и токенов привязки Telegram.
 * В dev без SESSION_SECRET берём TELEGRAM_WEBHOOK_SECRET (с предупреждением),
 * в production без SESSION_SECRET кабинет не работает — это осознанно.
 */
export function sessionSecret(): string {
  const env = serverEnv();
  if (env.SESSION_SECRET) return env.SESSION_SECRET;

  if (process.env.NODE_ENV !== "production" && env.TELEGRAM_WEBHOOK_SECRET) {
    if (!warned) {
      warned = true;
      console.warn("[auth] SESSION_SECRET не задан, использую TELEGRAM_WEBHOOK_SECRET (только для dev)");
    }
    return env.TELEGRAM_WEBHOOK_SECRET;
  }
  throw new Error("Не задана переменная окружения SESSION_SECRET");
}
