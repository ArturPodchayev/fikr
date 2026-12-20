"use client";

import { useSyncExternalStore, type ReactNode } from "react";

type Tab = "reviews" | "profile";

/** Вкладка помнится в пределах вкладки Telegram: после смены языка или /me/able — та же. */
const KEY = "fikr:tma-tab";
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function read(): Tab {
  try {
    return sessionStorage.getItem(KEY) === "profile" ? "profile" : "reviews";
  } catch {
    return "reviews";
  }
}
function write(tab: Tab): void {
  try {
    sessionStorage.setItem(KEY, tab);
  } catch {
    // Приватный режим: вкладка просто не запомнится.
  }
  for (const listener of listeners) listener();
}

/**
 * Две вкладки Mini App: «Мои отзывы» и «Профиль». Оба экрана рендерит сервер,
 * здесь только переключатель — сегмент, как в настройках Telegram.
 */
export function TmaTabs({
  labels,
  reviews,
  profile,
}: {
  labels: { reviews: string; profile: string };
  reviews: ReactNode;
  profile: ReactNode;
}) {
  const tab = useSyncExternalStore(subscribe, read, () => "reviews" as Tab);
  const tabs = [
    { id: "reviews" as const, label: labels.reviews },
    { id: "profile" as const, label: labels.profile },
  ];

  return (
    <>
      <div className="sticky top-0 z-10 -mx-4 bg-background px-4 pb-3 pt-3">
        <div role="tablist" className="relative grid grid-cols-2 rounded-[12px] bg-surface-soft p-1">
          <span
            aria-hidden
            className="tma-seg-thumb absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-[9px] bg-surface shadow-[0_1px_3px_rgb(0_0_0/0.12)]"
            style={{ transform: tab === "profile" ? "translateX(100%)" : "none" }}
          />
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              id={`tma-tab-${item.id}`}
              aria-selected={tab === item.id}
              aria-controls={`tma-panel-${item.id}`}
              onClick={() => write(item.id)}
              className={`relative h-9 rounded-[9px] text-sm font-semibold transition-colors ${
                tab === item.id ? "text-foreground" : "text-ink-faint"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
      <div
        key={tab}
        role="tabpanel"
        id={`tma-panel-${tab}`}
        aria-labelledby={`tma-tab-${tab}`}
        className="tma-fade flex flex-col gap-3"
      >
        {tab === "reviews" ? reviews : profile}
      </div>
    </>
  );
}
