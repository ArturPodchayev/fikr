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
    return <p className="text-sm text-stone-500">{labels.soon}</p>;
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
          className="pr glass rounded-full px-4 py-3 font-semibold"
        >
          {labels.loginLink}
        </a>
        <p className="text-pretty text-xs text-stone-500">{labels.inAppHint}</p>
      </div>
    );
  }

  return (
    <a
      href={`/api/auth/telegram/start?locale=${locale}${next ? `&next=${encodeURIComponent(next)}` : ""}`}
      className="pr rounded-full bg-[#2AABEE] px-4 py-3 font-bold text-white"
    >
      {labels.telegram}
    </a>
  );
}
