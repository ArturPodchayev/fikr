"use client";

import { useCallback, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { applyTheme, rememberTheme, storedTheme, THEMES, type Theme } from "@/lib/theme";

/**
 * Переключатель темы кабинета: светлая, тёмная, как в системе. Сам выбор,
 * его хранение и скрипт в <head> (без него при загрузке мигает чужая тема) —
 * в src/lib/theme.ts.
 */

/** Выбор живёт в localStorage, а не в состоянии React: подписываемся на него. */
const THEME_CHANGED = "fikr:theme";

function subscribe(onChange: () => void) {
  window.addEventListener(THEME_CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(THEME_CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Короткий плавный переход: класс живёт ровно столько, сколько идёт анимация. */
function withTransition(run: () => void) {
  const html = document.documentElement;
  html.classList.add("theme-anim");
  run();
  window.setTimeout(() => html.classList.remove("theme-anim"), 250);
}

const ICONS: Record<Theme, ReactNode> = {
  light: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6l1.4 1.4m10 10 1.4 1.4m0-12.8-1.4 1.4m-10 10-1.4 1.4" />
    </>
  ),
  dark: <path d="M20 13.5A8 8 0 0 1 10.5 4a8 8 0 1 0 9.5 9.5Z" />,
  system: (
    <>
      <rect x="3" y="5" width="18" height="12" rx="2" />
      <path d="M9 21h6" />
    </>
  ),
};

export function ThemeSwitch({ labels, hint }: { labels: Record<Theme, string>; hint: string }) {
  // На сервере выбора не видно: до гидрации подсвечен «как в системе»,
  // саму тему к этому моменту уже поставил скрипт из <head>.
  const theme = useSyncExternalStore(subscribe, storedTheme, () => "system" as Theme);

  // «Как в системе» слушает систему, пока выбран именно он.
  useEffect(() => {
    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => withTransition(() => applyTheme("system"));
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, [theme]);

  const choose = useCallback((value: Theme) => {
    rememberTheme(value);
    window.dispatchEvent(new Event(THEME_CHANGED));
    withTransition(() => applyTheme(value));
  }, []);

  return (
    <div
      role="group"
      aria-label={hint}
      className="flex shrink-0 items-center gap-0.5 rounded-[10px] bg-surface p-1 lg:border lg:border-line"
    >
      {THEMES.map((value) => (
        <button
          key={value}
          type="button"
          onClick={() => choose(value)}
          aria-pressed={theme === value}
          title={labels[value]}
          className={`pr grid size-9 place-items-center rounded-[8px] transition-colors ${
            theme === value
              ? "bg-surface-soft text-foreground"
              : "text-ink-soft hover:bg-surface-soft hover:text-foreground"
          }`}
        >
          <svg
            viewBox="0 0 24 24"
            aria-hidden
            className="size-[18px]"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.7}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {ICONS[value]}
          </svg>
          <span className="sr-only">{labels[value]}</span>
        </button>
      ))}
    </div>
  );
}
