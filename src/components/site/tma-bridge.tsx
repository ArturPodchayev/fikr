"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  getTmaBack,
  getTmaMain,
  serverTmaBack,
  serverTmaMain,
  subscribeTmaBack,
  subscribeTmaMain,
} from "./tma-main";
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
  platform?: string;
  close?(): void;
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

/** Отзыв только что отправлен из формы: «назад» со страницы отзыва ведёт домой, а не в форму. */
export const TMA_FROM_NEW = "fikr:tma-from-new";

export function TmaBridge({
  newHref,
  mainLabel,
  homeLabel,
  chatLabel,
}: {
  newHref: string;
  mainLabel: string;
  /** «Мои отзывы»: главная кнопка на странице отзыва — там «оставить отзыв» не к месту. */
  homeLabel: string;
  /** «Отправить скриншот в чат»: отзыв опубликован, скриншот ждёт бот. */
  chatLabel: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  // Кнопку экрана (форма отзыва, форма Able) регистрирует сама страница.
  const screen = useSyncExternalStore(subscribeTmaMain, getTmaMain, serverTmaMain);
  const screenBack = useSyncExternalStore(subscribeTmaBack, getTmaBack, serverTmaBack);
  // WebApp появляется после загрузки скрипта Telegram. Все подписки ниже ждут его,
  // поэтому обработчик кнопки не может зарегистрироваться дважды.
  const [tg, setTg] = useState<TelegramWebApp | null>(null);

  useEffect(() => {
    if (sessionStorage.getItem(TMA_FLAG) !== "1") return;
    document.documentElement.classList.add("tma");
    let alive = true;
    withWebApp((loaded) => {
      if (alive) setTg(loaded);
    });
    return () => {
      alive = false;
    };
  }, []);

  // /me внутри Mini App — это её дом.
  useEffect(() => {
    if (sessionStorage.getItem(TMA_FLAG) !== "1") return;
    if (/^(\/ru)?\/me\/?$/.test(pathname)) router.replace(tmaHomeHref(pathname));
  }, [pathname, router]);

  useEffect(() => {
    if (!tg) return;
    tg.ready();
    tg.expand();
    // Лента прокручивается свайпом вниз — он не должен закрывать приложение.
    tg.disableVerticalSwipes?.();
    applyTmaTheme(tg);
    const onTheme = () => applyTmaTheme(tg);
    tg.onEvent?.("themeChanged", onTheme);
    // Тактильный отклик на нажатия внутри приложения: один слушатель на документ.
    const onTap = (event: Event) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest?.("button, a, [role='button'], label, summary")) return;
      // Выбор файла на iPhone открывает системный лист: лишние события Telegram его не трогают.
      if (target.closest("[data-file-pick]")) return;
      tg.HapticFeedback?.impactOccurred?.("light");
    };
    document.addEventListener("pointerdown", onTap, { passive: true, capture: true });
    return () => {
      document.removeEventListener("pointerdown", onTap, { capture: true });
      tg.offEvent?.("themeChanged", onTheme);
    };
  }, [tg]);

  useEffect(() => {
    const button = tg?.BackButton;
    if (!button) return;
    const isHome = /^(\/ru)?\/tma\/home\/?$/.test(pathname);
    if (isHome && !screenBack) {
      button.hide();
      return;
    }
    const fromNew = /^(\/ru)?\/c\//.test(pathname) && sessionStorage.getItem(TMA_FROM_NEW) === "1";
    const onBack = () => {
      if (screenBack) return screenBack();
      if (fromNew) {
        sessionStorage.removeItem(TMA_FROM_NEW);
        return router.replace(tmaHomeHref(pathname));
      }
      window.history.back();
    };
    button.onClick(onBack);
    button.show();
    return () => button.offClick(onBack);
  }, [tg, pathname, screenBack, router]);

  // По умолчанию кнопка ведёт в форму отзыва; на самих формах она их отправляет.
  useEffect(() => {
    const button = tg?.MainButton;
    if (!button) return;
    // На странице отзыва кнопка ведёт к своим отзывам, на остальных — в форму.
    const onReview = /^(\/ru)?\/c\//.test(pathname);
    const toChat = onReview && new URLSearchParams(window.location.search).get("photo") === "chat";
    const onMain = () => {
      tg.HapticFeedback?.impactOccurred?.("medium");
      if (screen) return screen.onClick();
      // Скриншот ждёт бот: закрываем Mini App, под ней — чат с его просьбой.
      if (toChat && tg.close) return tg.close();
      if (onReview) {
        sessionStorage.removeItem(TMA_FROM_NEW);
        return router.push(tmaHomeHref(pathname));
      }
      router.push(newHref);
    };
    button.setParams({
      text: screen?.label ?? (toChat ? chatLabel : onReview ? homeLabel : mainLabel),
      color: MAIN_BG,
      text_color: MAIN_INK,
      is_active: screen ? screen.enabled !== false && !screen.loading : true,
      is_visible: true,
    });
    if (screen?.loading) button.showProgress?.(false);
    else button.hideProgress?.();
    button.onClick(onMain);
    return () => button.offClick(onMain);
  }, [tg, screen, mainLabel, homeLabel, chatLabel, newHref, router, pathname]);

  // Форма отзыва открывается мгновенно: код страницы грузим заранее.
  useEffect(() => {
    if (tg) router.prefetch(newHref);
  }, [tg, router, newHref]);

  return null;
}
