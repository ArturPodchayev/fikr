"use client";

import { useSyncExternalStore } from "react";
import { detectTelegramInApp } from "@/lib/telegram-webview";

/** Признак не меняется за время жизни страницы — подписка ничего не слушает. */
const subscribeNever = () => () => undefined;

/**
 * Экран входа. Во встроенном браузере Telegram OIDC-кнопку не показываем вовсе:
 * oauth.telegram.org не умеет переключиться обратно в приложение (на iPhone
 * «Continue with Telegram» и вход по номеру просто ничего не делают).
 * Вместо неё — Mini App (там автологин по initData) и ссылка входа из бота.
 */
export function LoginButtons({
  locale,
  bot,
  next = "",
  labels,
}: {
  locale: string;
  bot: string | null;
  /** Куда вернуть после входа: служебные разделы заворачивают на /me. */
  next?: string;
  labels: {
    telegram: string;
    openApp: string;
    loginLink: string;
    inAppHint: string;
    soon: string;
  };
}) {
  // До гидратации показываем безопасный вариант (кнопки для Telegram), чтобы
  // внутри Telegram не мигала нерабочая OIDC-кнопка.
  const inApp = useSyncExternalStore(subscribeNever, detectTelegramInApp, () => true);

  if (!bot) {
    return <p className="text-sm text-ink-faint">{labels.soon}</p>;
  }

  if (inApp) {
    return (
      <div className="flex flex-col gap-2">
        <a
          href={`https://t.me/${bot}/app`}
          className="pr rounded-full bg-primary px-4 py-3 font-bold text-primary-ink"
        >
          {labels.openApp}
        </a>
        <a
          href={`https://t.me/${bot}?start=login`}
          className="pr rounded-full border border-line bg-surface px-4 py-3 font-semibold"
        >
          {labels.loginLink}
        </a>
        <p className="text-pretty text-xs text-ink-faint">{labels.inAppHint}</p>
      </div>
    );
  }

  return (
    <a
      href={`/api/auth/telegram/start?locale=${locale}${next ? `&next=${encodeURIComponent(next)}` : ""}`}
      className="pr inline-flex items-center justify-center gap-2 rounded-full bg-telegram px-4 py-3 font-bold text-telegram-ink"
    >
      <TelegramMark />
      {labels.telegram}
    </a>
  );
}

/** Самолётик Telegram: узнаваемость бренда держит иконка, а не цвет текста. */
function TelegramMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-5 flex-none" fill="currentColor">
      <path d="M21.8 4.3 18.9 19c-.2 1-.8 1.2-1.6.7l-4.4-3.2-2.1 2c-.2.2-.4.4-.9.4l.3-4.5 8.2-7.4c.4-.3-.1-.5-.6-.2L7.7 13 3.4 11.6c-.9-.3-.9-.9.2-1.3l17-6.6c.8-.3 1.4.2 1.2 1.1Z" />
    </svg>
  );
}
