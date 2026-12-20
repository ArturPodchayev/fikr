"use client";

import { useState, useSyncExternalStore } from "react";

const noop = () => () => {};

/**
 * Скопировать готовую фразу с источником — или отдать её системному «Поделиться»
 * на телефоне. Источник едет вместе с цифрой: без него цифру процитируют голой.
 */
export function CopyFact({
  text,
  labels,
}: {
  text: string;
  labels: { copy: string; copied: string; share: string };
}) {
  const [copied, setCopied] = useState(false);
  // Узнаём после гидратации: на сервере navigator нет, и разметка не должна разойтись.
  const canShare = useSyncExternalStore(
    noop,
    () => typeof navigator.share === "function",
    () => false,
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Буфер недоступен (старый браузер, http): выделить текст пользователь может сам.
    }
  };

  const share = async () => {
    try {
      await navigator.share({ text });
    } catch {
      // Пользователь закрыл окно — это не ошибка.
    }
  };

  return (
    <span className="flex shrink-0 items-center gap-1">
      <button
        type="button"
        onClick={copy}
        className="pr h-9 rounded-[10px] border border-line bg-surface px-3 text-xs font-semibold text-ink-soft transition-colors hover:text-foreground"
      >
        {copied ? labels.copied : labels.copy}
      </button>
      {canShare ? (
        <button
          type="button"
          onClick={share}
          className="pr h-9 rounded-[10px] border border-line bg-surface px-3 text-xs font-semibold text-ink-soft transition-colors hover:text-foreground"
        >
          {labels.share}
        </button>
      ) : null}
    </span>
  );
}
