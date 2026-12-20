"use client";

import { useEffect, useSyncExternalStore } from "react";
import { TMA_FLAG } from "./tma-bridge";

/**
 * Главная кнопка Telegram на конкретном экране: форма сама говорит, что на ней
 * написано и что она делает. Нет регистрации — TmaBridge показывает «Оставить отзыв».
 */
export interface TmaMainButton {
  label: string;
  onClick: () => void;
  /** Неактивная кнопка видна, но не нажимается (нет согласия, идёт отправка). */
  enabled?: boolean;
  loading?: boolean;
}

let current: TmaMainButton | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function subscribeTmaMain(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getTmaMain(): TmaMainButton | null {
  return current;
}

export function serverTmaMain(): null {
  return null;
}

export function setTmaMain(next: TmaMainButton | null): void {
  current = next;
  emit();
}

/** Регистрирует главную кнопку на время жизни экрана. */
export function useTmaMainButton(button: TmaMainButton | null): void {
  const { label, onClick, enabled = true, loading = false } = button ?? {};
  useEffect(() => {
    if (!label || !onClick) {
      setTmaMain(null);
      return;
    }
    setTmaMain({ label, onClick, enabled, loading });
    return () => setTmaMain(null);
  }, [label, onClick, enabled, loading]);
}

const noopSubscribe = () => () => undefined;
const readTmaFlag = () => sessionStorage.getItem(TMA_FLAG) === "1";
const notTma = () => false;

/** Мы внутри Mini App: флаг ставится на /tma при входе. */
export function useIsTma(): boolean {
  return useSyncExternalStore(noopSubscribe, readTmaFlag, notTma);
}

/**
 * BackButton Telegram на конкретном экране: шаги формы возвращают на прошлый шаг,
 * а не уходят со страницы. Нет регистрации — TmaBridge делает history.back().
 */
let back: (() => void) | null = null;
const backListeners = new Set<() => void>();

export function subscribeTmaBack(listener: () => void): () => void {
  backListeners.add(listener);
  return () => backListeners.delete(listener);
}

export function getTmaBack(): (() => void) | null {
  return back;
}

export function serverTmaBack(): null {
  return null;
}

export function useTmaBackButton(handler: (() => void) | null): void {
  useEffect(() => {
    back = handler;
    for (const listener of backListeners) listener();
    return () => {
      back = null;
      for (const listener of backListeners) listener();
    };
  }, [handler]);
}

/** Тактильный отклик Telegram; вне Mini App — ничего. */
export function haptic(kind: "light" | "medium" | "success" | "error" | "warning"): void {
  const tg = (window as unknown as {
    Telegram?: {
      WebApp?: {
        HapticFeedback?: {
          impactOccurred?(style: string): void;
          notificationOccurred?(type: string): void;
        };
      };
    };
  }).Telegram?.WebApp?.HapticFeedback;
  try {
    if (kind === "light" || kind === "medium") tg?.impactOccurred?.(kind);
    else tg?.notificationOccurred?.(kind);
  } catch {
    // Старый клиент без haptics.
  }
}
