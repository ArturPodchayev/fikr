"use client";

import { useSyncExternalStore } from "react";
import { detectTelegramInApp } from "@/lib/telegram-webview";

/** Признак не меняется за время жизни страницы — подписка ничего не слушает. */
const subscribeNever = () => () => undefined;

/**
 * Вход в кабинет через Telegram. Во встроенном браузере Telegram OIDC-кнопку
 * не показываем: oauth.telegram.org оттуда не может переключиться в само
 * приложение. Там ведём в бота — он опознаёт сотрудника по Telegram-id и
 * присылает одноразовую ссылку-вход.
 */
export function TelegramEntry({
  web,
  bot,
  labels,
}: {
  /** Адрес OIDC-входа (обычный браузер). */
  web: string;
  /** Ссылка в бота для встроенного браузера. null — имя бота не настроено. */
  bot: string | null;
  labels: { web: string; hint?: string; bot: string; botHint: string };
}) {
  // До гидратации показываем безопасный вариант: внутри Telegram не должна
  // мигать нерабочая OIDC-кнопка.
  const inApp = useSyncExternalStore(subscribeNever, detectTelegramInApp, () => true);
  const viaBot = inApp && bot !== null;

  return (
    <div className="flex flex-col gap-2">
      <a
        href={viaBot ? bot! : web}
        className="pr flex h-11 items-center justify-center rounded-[10px] bg-primary px-5 text-center font-semibold text-primary-ink"
      >
        {viaBot ? labels.bot : labels.web}
      </a>
      <p className="text-pretty text-xs text-ink-faint">{viaBot ? labels.botHint : labels.hint}</p>
    </div>
  );
}
