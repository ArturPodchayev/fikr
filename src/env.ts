import { z } from "zod";

/**
 * Единая точка доступа к переменным окружения.
 * Все ключи опциональны на уровне схемы: приложение собирается и стартует
 * без них, а конкретная фича требует свой ключ через `requireEnv`.
 */

// Пустая строка в env (частый случай в Vercel UI) = переменная не задана.
const optionalString = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z.string().optional(),
);

const serverSchema = z.object({
  DATABASE_URL: optionalString,
  DIRECT_URL: optionalString,
  TELEGRAM_BOT_TOKEN: optionalString,
  TELEGRAM_WEBHOOK_SECRET: optionalString,
  POSTHOG_API_KEY: optionalString,
  POSTHOG_HOST: optionalString,
  SUPABASE_URL: optionalString,
  SUPABASE_SERVICE_ROLE_KEY: optionalString,
  SUPABASE_STORAGE_BUCKET: optionalString,
  SPEKO_API_KEY: optionalString,
  /** Kotib AI (platform.kotib.ai) — распознавание узбекской и русской речи. Только сервер. */
  KOTIB_API_KEY: optionalString,
  ANTHROPIC_API_KEY: optionalString,
  /** deepseek | anthropic | speko | none; пусто — первый провайдер с ключом. */
  LLM_PROVIDER: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.enum(["deepseek", "anthropic", "speko", "none"]).optional(),
  ),
  DEEPSEEK_API_KEY: optionalString,
  DEEPSEEK_BASE_URL: optionalString,
  DEEPSEEK_MODEL_FAST: optionalString,
  DEEPSEEK_MODEL_WRITER: optionalString,
  /** Чтение скриншотов и фото: gemini | none; пусто — Gemini, если есть ключ. */
  VISION_PROVIDER: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.enum(["gemini", "none"]).optional(),
  ),
  GEMINI_API_KEY: optionalString,
  GEMINI_VISION_MODEL: optionalString,
  /** «Войти через Telegram» (OIDC): Client ID / Secret из @BotFather → бот → Login Widget. */
  TELEGRAM_LOGIN_CLIENT_ID: optionalString,
  TELEGRAM_LOGIN_CLIENT_SECRET: optionalString,
  /** Able ID (биометрия, theable.tech): off | live; пусто — off. Только сервер.
   * live требует ABLEID_BASE_URL, ABLEID_PROJECT_ID, ABLEID_SECRET — демо-режима нет. */
  ABLEID_MODE: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.enum(["off", "live"]).optional(),
  ),
  ABLEID_BASE_URL: optionalString,
  ABLEID_PROJECT_ID: optionalString,
  ABLEID_SECRET: optionalString,
  /** Токен нашего исходящего прокси к Able (Vercel режется по IP): уходит заголовком
   * x-able-proxy-token. Пусто — ходим напрямую, без прокси. */
  ABLE_PROXY_TOKEN: optionalString,
  /** Подпись cookie сессии кабинета и токенов привязки Telegram (>= 32 символа). */
  SESSION_SECRET: optionalString,
  /** Почта (Resend) — только ссылка-вход в кабинет. Без ключа вход по почте не показывается. */
  RESEND_API_KEY: optionalString,
  /** Отправитель писем: «fikrhaq <no-reply@fikrhaq.uz>». Домен должен быть подтверждён в Resend. */
  MAIL_FROM: optionalString,
  /** Telegram-id суперадминов через запятую: им открыт /admin и /media. Пусто — /admin закрыт всем. */
  SUPERADMIN_TG_IDS: optionalString,
  /** Слаги компаний, которым открыт /media (медиа-срез рынка), через запятую. */
  MEDIA_COMPANY_SLUGS: optionalString,
});

const clientSchema = z.object({
  NEXT_PUBLIC_APP_URL: optionalString,
  NEXT_PUBLIC_POSTHOG_KEY: optionalString,
  NEXT_PUBLIC_POSTHOG_HOST: optionalString,
  NEXT_PUBLIC_TELEGRAM_BOT_USERNAME: optionalString,
});

export type ServerEnv = z.infer<typeof serverSchema>;
export type ClientEnv = z.infer<typeof clientSchema>;

// NEXT_PUBLIC_* должны упоминаться буквально, чтобы Next.js подставил их в клиентский бандл.
export const clientEnv: ClientEnv = clientSchema.parse({
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  NEXT_PUBLIC_POSTHOG_KEY: process.env.NEXT_PUBLIC_POSTHOG_KEY,
  NEXT_PUBLIC_POSTHOG_HOST: process.env.NEXT_PUBLIC_POSTHOG_HOST,
  NEXT_PUBLIC_TELEGRAM_BOT_USERNAME:
    process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME,
});

let cachedServerEnv: ServerEnv | undefined;

export function serverEnv(): ServerEnv {
  if (typeof window !== "undefined") {
    throw new Error("serverEnv() вызван на клиенте");
  }
  cachedServerEnv ??= serverSchema.parse(process.env);
  return cachedServerEnv;
}

export function requireEnv<K extends keyof ServerEnv>(key: K): string {
  const value = serverEnv()[key];
  if (!value) {
    throw new Error(`Не задана переменная окружения ${key}`);
  }
  return value;
}

export const POSTHOG_DEFAULT_HOST = "https://eu.i.posthog.com";
