import "server-only";
import { serverEnv } from "@/env";
import { appUrl } from "@/lib/urls";
import type { OidcClient } from "@/server/auth/telegram-oidc";

export const OIDC_STATE_COOKIE = "fikr_oidc";
export const OIDC_STATE_TTL_SECONDS = 10 * 60;

/** null — вход через Telegram не настроен (нет Client ID / Secret из BotFather). */
export function telegramLoginClient(): OidcClient | null {
  const env = serverEnv();
  if (!env.TELEGRAM_LOGIN_CLIENT_ID || !env.TELEGRAM_LOGIN_CLIENT_SECRET) return null;
  return {
    clientId: env.TELEGRAM_LOGIN_CLIENT_ID,
    clientSecret: env.TELEGRAM_LOGIN_CLIENT_SECRET,
    redirectUri: `${appUrl()}/api/auth/telegram/callback`,
  };
}

/** Путь на сайте с учётом локали: uz — без префикса, ru — /ru. */
export function localePath(locale: string | undefined, path: string): string {
  return `${appUrl()}${locale === "ru" ? "/ru" : ""}${path}`;
}
