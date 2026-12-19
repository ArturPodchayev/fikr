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
