"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { getTmaMain, serverTmaMain, subscribeTmaMain } from "./tma-main";
import { applyTmaTheme } from "./tma-theme";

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
type CloudStorage = {
  getItem(key: string, cb: (error: unknown, value?: string) => void): void;
  setItem(key: string, value: string, cb?: (error: unknown, ok?: boolean) => void): void;
};
export type TelegramWebApp = {
  initData: string;
  colorScheme?: "light" | "dark";
  themeParams?: Record<string, string | undefined>;
  ready(): void;
  expand(): void;
  setHeaderColor?(color: string): void;
  setBackgroundColor?(color: string): void;
  setBottomBarColor?(color: string): void;
  disableVerticalSwipes?(): void;
  onEvent?(event: "themeChanged", cb: () => void): void;
  offEvent?(event: "themeChanged", cb: () => void): void;
  CloudStorage?: CloudStorage;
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
export function withWebApp(cb: (tg: TelegramWebApp) => void): void {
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

/** Главная кнопка Telegram — та же орхидея, что у главной кнопки сайта. */
const MAIN_BG = "#8a1c7c";
const MAIN_INK = "#ffffff";

/** Дом Mini App: «Мои отзывы» и профиль. */
export function tmaHomeHref(pathname: string): string {
  return /^\/ru(\/|$)/.test(pathname) ? "/ru/tma/home" : "/tma/home";
}

/**
 * Внутри Telegram Mini App: без шапки сайта (класс `tma` на <html>), материал
 * из темы Telegram, MainButton в орхидее (её текст и действие задаёт экран через
 * useTmaMainButton), BackButton на внутренних страницах. /me здесь — это дом Mini App.
 */

export function TmaBridge({ newHref, mainLabel }: { newHref: string; mainLabel: string }) {
  const pathname = usePathname();
  const router = useRouter();
  // Кнопку экрана (форма отзыва, форма Able) регистрирует сама страница.
  const screen = useSyncExternalStore(subscribeTmaMain, getTmaMain, serverTmaMain);

  useEffect(() => {
    if (sessionStorage.getItem(TMA_FLAG) !== "1") return;
    document.documentElement.classList.add("tma");
    if (/^(\/ru)?\/me\/?$/.test(pathname)) {
      router.replace(tmaHomeHref(pathname));
      return;
    }

    let cleanup: (() => void) | undefined;
    withWebApp((tg) => {
      tg.ready();
      tg.expand();
      // Лента прокручивается свайпом вниз — он не должен закрывать приложение.
      tg.disableVerticalSwipes?.();
      applyTmaTheme(tg);
      const onTheme = () => applyTmaTheme(tg);
      tg.onEvent?.("themeChanged", onTheme);

      const isHome = /^(\/ru)?\/tma\/home\/?$/.test(pathname);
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
        tg.offEvent?.("themeChanged", onTheme);
        tg.BackButton?.offClick(onBack);
        tg.MainButton?.offClick(onMain);
      };
    });
    return () => cleanup?.();
  }, [pathname, newHref, mainLabel, router, screen]);

  return null;
}
