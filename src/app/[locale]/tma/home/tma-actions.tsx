"use client";

import type { ReactNode } from "react";
import { REPLAY_EVENT } from "./tma-onboarding";

/** Строка профиля «Как это работает»: заново открывает онбординг. */
export function ReplayOnboarding({ children }: { children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(REPLAY_EVENT))}
      className="flex min-h-12 w-full items-center gap-3 px-4 text-left active:bg-surface-soft"
    >
      {children}
    </button>
  );
}
