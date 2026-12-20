"use client";

import { useState, useTransition } from "react";
import { meTooAction } from "@/app/[locale]/me-too-action";
import { getWebApp } from "./tma-bridge";

/**
 * Кнопка «у меня тоже»: +1 сразу, без ожидания сервера, с подскоком счётчика.
 * Не вошёл — ведём в бота (там голос засчитается по Telegram-аккаунту).
 */
export function MeTooButton({
  incidentId,
  count,
  voted: initiallyVoted,
  botHref,
  labels,
  size = "md",
}: {
  incidentId: string;
  count: number;
  voted: boolean;
  botHref: string | null;
  labels: { idle: string; done: string };
  size?: "sm" | "md";
}) {
  const [voted, setVoted] = useState(initiallyVoted);
  const [total, setTotal] = useState(count);
  const [bump, setBump] = useState(0);
  const [, startTransition] = useTransition();

  const click = () => {
    if (voted) return;
    const tg = getWebApp();
    tg?.HapticFeedback?.impactOccurred?.("medium");
    setVoted(true);
    setTotal((n) => n + 1);
    setBump((b) => b + 1);
    startTransition(async () => {
      const result = await meTooAction(incidentId, tg?.initData ?? "", Boolean(tg?.initData)).catch(() => null);
      if (result?.status === "ok") {
        setTotal(result.total);
        tg?.HapticFeedback?.notificationOccurred?.("success");
        return;
      }
      // Не засчиталось — откатываем, а невошедшего отправляем в бота.
      setVoted(false);
      setTotal((n) => Math.max(0, n - 1));
      if (result?.status === "login" && botHref) {
        if (tg?.openTelegramLink) tg.openTelegramLink(botHref);
        else window.location.href = botHref;
      }
    });
  };

  const h = size === "sm" ? "h-9 px-3 text-[13px]" : "h-11 px-4 text-sm";
  return (
    <button
      type="button"
      onClick={click}
      aria-pressed={voted}
      className={`metoo pr inline-flex flex-none items-center gap-2 rounded-full font-semibold transition-colors ${h} ${
        voted ? "bg-ok-soft text-ok" : "bg-primary text-primary-ink"
      }`}
    >
      <span aria-hidden className="grid size-4 place-items-center">
        {voted ? (
          <svg key="c" viewBox="0 0 16 16" className="metoo-pop size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m3.5 8.5 3 3 6-6.5" />
          </svg>
        ) : (
          <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M8 3.5v9M3.5 8h9" />
          </svg>
        )}
      </span>
      <span>{voted ? labels.done : labels.idle}</span>
      <span key={bump} className={`tabular-nums ${bump ? "metoo-bump" : ""}`}>
        {total}
      </span>
    </button>
  );
}
