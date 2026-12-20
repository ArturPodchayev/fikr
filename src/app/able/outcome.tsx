"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ABLE_POLL_INTERVAL_MS,
  ABLE_POLL_TIMEOUT_MS,
  ABLE_REDIRECT_DELAY_MS,
  ableAutoRedirect,
  type AbleOutcome,
} from "@/server/identity/able-result";

export interface AbleOutcomeLabels {
  done: string;
  doneText: string;
  waiting: string;
  waitingLong: string;
  fail: string;
  failText: string;
  backToBot: string;
  openSite: string;
  retry: string;
}

/**
 * Экран возврата: статус (проверено / ждём результат / ошибка), опрос вебхука
 * раз в 2 с не дольше 30 с и возврат в Telegram или на сайт.
 */
export function AbleOutcomeView(props: {
  initial: AbleOutcome;
  channel: string | null;
  telegramHref: string | null;
  siteHref: string;
  retryHref: string;
  labels: AbleOutcomeLabels;
}) {
  const { labels } = props;
  const [outcome, setOutcome] = useState<AbleOutcome>(props.initial);
  const [slow, setSlow] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const stop = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  }, []);

  useEffect(() => {
    if (outcome !== "waiting") return;
    const started = Date.now();
    timer.current = setInterval(async () => {
      if (Date.now() - started > ABLE_POLL_TIMEOUT_MS) {
        stop();
        setSlow(true);
        return;
      }
      const res = await fetch("/api/able/status", { cache: "no-store" }).catch(() => null);
      if (!res?.ok) return;
      const body = (await res.json()) as { status?: string };
      if (body.status === "passed") {
        stop();
        setOutcome("passed");
      } else if (body.status === "failed" || body.status === "expired") {
        stop();
        setOutcome("failed");
      }
    }, ABLE_POLL_INTERVAL_MS);
    return stop;
  }, [outcome, stop]);

  useEffect(() => {
    if (!ableAutoRedirect(props.channel, outcome)) return;
    const t = setTimeout(() => window.location.replace(props.siteHref), ABLE_REDIRECT_DELAY_MS);
    return () => clearTimeout(t);
  }, [outcome, props.channel, props.siteHref]);

  return (
    <>
      {outcome === "passed" ? (
        <>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-[-0.02em] text-ok">
            <svg viewBox="0 0 24 24" aria-hidden className="size-6 flex-none" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
              <path d="m4.5 12.5 5 5 10-11" />
            </svg>
            {labels.done}
          </h1>
          <p className="text-pretty text-ink-soft">{labels.doneText}</p>
        </>
      ) : outcome === "waiting" ? (
        <>
          <h1 className="text-2xl font-extrabold tracking-[-0.02em]">{labels.waiting}</h1>
          <p className="flex items-center gap-2 text-pretty text-ink-soft">
            <span className="inline-block size-2 animate-pulse rounded-full bg-accent" aria-hidden />
            {slow ? labels.waitingLong : labels.waiting}
          </p>
        </>
      ) : (
        <>
          <h1 className="text-2xl font-extrabold tracking-[-0.02em]">{labels.fail}</h1>
          <p className="text-pretty text-ink-soft">{labels.failText}</p>
        </>
      )}

      <div className="mt-2 flex w-full flex-col gap-2.5">
        {props.telegramHref ? (
          <a
            href={props.telegramHref}
            className="pr flex h-14 items-center justify-center rounded-[10px] bg-primary px-5 text-base font-semibold text-primary-ink"
          >
            {labels.backToBot}
          </a>
        ) : null}
        <a
          href={outcome === "failed" ? props.retryHref : props.siteHref}
          className="pr flex h-12 items-center justify-center rounded-[10px] border border-line-strong bg-surface px-5 text-sm font-semibold"
        >
          {outcome === "failed" ? labels.retry : labels.openSite}
        </a>
      </div>
    </>
  );
}
