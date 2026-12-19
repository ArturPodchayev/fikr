"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/** Флаг «мы внутри Telegram Mini App»: ставится на /tma при успешном входе. */
export const TMA_FLAG = "fikr:tma";

type MainButton = {
  setParams(p: { text: string; color?: string; text_color?: string; is_visible?: boolean }): void;
  onClick(cb: () => void): void;
  offClick(cb: () => void): void;
  show(): void;
  hide(): void;
};
type BackButton = { show(): void; hide(): void; onClick(cb: () => void): void; offClick(cb: () => void): void };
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
 * цвета шапки WebView под палитру, MainButton «Пожаловаться» → чат бота,
 * BackButton на внутренних страницах.
 */
export function TmaBridge({ botUrl, mainLabel }: { botUrl: string | null; mainLabel: string }) {
  const pathname = usePathname();

  useEffect(() => {
    if (sessionStorage.getItem(TMA_FLAG) !== "1") return;
    document.documentElement.classList.add("tma");

    let cleanup: (() => void) | undefined;
    withWebApp((tg) => {
      tg.ready();
      tg.expand();
      tg.setHeaderColor?.("#140818");
      tg.setBackgroundColor?.("#140818");

      const isHome = /^(\/ru)?\/me\/?$/.test(pathname);
      const onBack = () => window.history.back();
      if (tg.BackButton) {
        if (isHome) tg.BackButton.hide();
        else {
          tg.BackButton.show();
          tg.BackButton.onClick(onBack);
        }
      }

      const onMain = () => {
        if (!botUrl) return;
        if (tg.openTelegramLink) tg.openTelegramLink(botUrl);
        else window.open(botUrl, "_blank");
      };
      if (tg.MainButton && botUrl) {
        tg.MainButton.setParams({ text: mainLabel, color: "#047857", text_color: "#ffffff" });
        tg.MainButton.onClick(onMain);
        tg.MainButton.show();
      }

      cleanup = () => {
        tg.BackButton?.offClick(onBack);
        tg.MainButton?.offClick(onMain);
      };
    });
    return () => cleanup?.();
  }, [pathname, botUrl, mainLabel]);

  return null;
}
