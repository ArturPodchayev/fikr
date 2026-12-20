"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { getTmaMain, serverTmaMain, subscribeTmaMain } from "./tma-main";

/** Флаг «мы внутри Telegram Mini App»: ставится на /tma при успешном входе. */
export const TMA_FLAG = "fikr:tma";

type MainButton = {
  setParams(p: {
    text: string;
    color?: string;
    text_color?: string;
    is_visible?: boolean;
    is_active?: boolean;
  }): void;
  onClick(cb: () => void): void;
  offClick(cb: () => void): void;
  show(): void;
  hide(): void;
  showProgress?(leaveActive?: boolean): void;
  hideProgress?(): void;
};
type BackButton = { show(): void; hide(): void; onClick(cb: () => void): void; offClick(cb: () => void): void };
type Haptic = {
  impactOccurred?(style: "light" | "medium" | "heavy" | "rigid" | "soft"): void;
  notificationOccurred?(type: "error" | "success" | "warning"): void;
};
export type TelegramWebApp = {
  initData: string;
  ready(): void;
  expand(): void;
  setHeaderColor?(color: string): void;
  setBackgroundColor?(color: string): void;
  openTelegramLink?(url: string): void;
  openLink?(url: string): void;
  MainButton?: MainButton;
  BackButton?: BackButton;
  HapticFeedback?: Haptic;
};

export function getWebApp(): TelegramWebApp | undefined {
  return (window as unknown as { Telegram?: { WebApp?: TelegramWebApp } }).Telegram?.WebApp;
}

/** Скрипт Telegram теряется при переходах — подгружаем заново внутри WebView. */
function withWebApp(cb: (tg: TelegramWebApp) => void): void {
  const tg = getWebApp();
  if (tg) return cb(tg);
  const existing = document.querySelector<HTMLScriptElement>("script[data-tma]");
  if (existing) {
    existing.addEventListener("load", () => {
      const loaded = getWebApp();
      if (loaded) cb(loaded);
    });
    return;
  }
  const script = document.createElement("script");
  script.src = "https://telegram.org/js/telegram-web-app.js";
  script.async = true;
  script.dataset.tma = "1";
  script.onload = () => {
    const loaded = getWebApp();
    if (loaded) cb(loaded);
  };
  document.head.appendChild(script);
}

/**
 * Внутри Telegram Mini App: компактный хром (класс `tma` на <html>),
 * цвета шапки WebView под палитру, MainButton в орхидее (её текст и действие
 * задаёт экран через useTmaMainButton), BackButton на внутренних страницах.
 */
/** Главная кнопка Telegram — та же орхидея, что у главной кнопки сайта. */
const MAIN_BG = "#8a1c7c";
const MAIN_INK = "#ffffff";
/** Фон WebView под бумажный фон сайта (--background светлой темы). */
const CHROME_BG = "#f6f4ef";

export function TmaBridge({ newHref, mainLabel }: { newHref: string; mainLabel: string }) {
  const pathname = usePathname();
  const router = useRouter();
  // Кнопку экрана (форма отзыва, форма Able) регистрирует сама страница.
  const screen = useSyncExternalStore(subscribeTmaMain, getTmaMain, serverTmaMain);

  useEffect(() => {
    if (sessionStorage.getItem(TMA_FLAG) !== "1") return;
    document.documentElement.classList.add("tma");

    let cleanup: (() => void) | undefined;
    withWebApp((tg) => {
      tg.ready();
      tg.expand();
      tg.setHeaderColor?.(CHROME_BG);
      tg.setBackgroundColor?.(CHROME_BG);

      const isHome = /^(\/ru)?\/me\/?$/.test(pathname);
      const onBack = () => window.history.back();
      if (tg.BackButton) {
        if (isHome) tg.BackButton.hide();
        else {
          tg.BackButton.show();
          tg.BackButton.onClick(onBack);
        }
      }

      // По умолчанию кнопка ведёт в форму отзыва; на самих формах она их отправляет.
      const onMain = () => {
        tg.HapticFeedback?.impactOccurred?.("medium");
        return screen ? screen.onClick() : router.push(newHref);
      };
      if (tg.MainButton) {
        tg.MainButton.setParams({
          text: screen?.label ?? mainLabel,
          color: MAIN_BG,
          text_color: MAIN_INK,
          is_active: screen ? screen.enabled !== false && !screen.loading : true,
        });
        if (screen?.loading) tg.MainButton.showProgress?.(false);
        else tg.MainButton.hideProgress?.();
        tg.MainButton.onClick(onMain);
        tg.MainButton.show();
      }

      // Тактильный отклик на нажатия внутри приложения: один слушатель на документ.
      const onTap = (event: Event) => {
        const target = event.target as HTMLElement | null;
        if (!target?.closest?.("button, a, [role='button'], label, summary")) return;
        tg.HapticFeedback?.impactOccurred?.("light");
      };
      document.addEventListener("pointerdown", onTap, { passive: true, capture: true });

      cleanup = () => {
        document.removeEventListener("pointerdown", onTap, { capture: true });
        tg.BackButton?.offClick(onBack);
        tg.MainButton?.offClick(onMain);
      };
    });
    return () => cleanup?.();
  }, [pathname, newHref, mainLabel, router, screen]);

  return null;
}
