"use client";

import { useEffect, useState } from "react";

/** Опрос /api/able/status раз в 2 секунды до 30 секунд — пока долетает вебхук. */
export function AblePoll(props: {
  waiting: string;
  waitingLong: string;
  done: string;
  fail: string;
  toProfile: string;
  retryLabel: string;
  profileHref: string;
  retryHref: string;
}) {
  const [state, setState] = useState<"waiting" | "long" | "passed" | "failed">("waiting");

  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(async () => {
      if (Date.now() - started > 30_000) {
        clearInterval(timer);
        setState("long");
        return;
      }
      const res = await fetch("/api/able/status", { cache: "no-store" }).catch(() => null);
      if (!res?.ok) return;
      const body = (await res.json()) as { status: string };
      if (body.status === "passed") {
        clearInterval(timer);
        setState("passed");
      } else if (body.status === "failed" || body.status === "expired") {
        clearInterval(timer);
        setState("failed");
      }
    }, 2000);
    return () => clearInterval(timer);
  }, []);

  if (state === "passed") {
    return (
      <>
        <h1 className="text-2xl font-bold tracking-tight text-brand-strong">{props.done}</h1>
        <a href={props.profileHref} className="font-medium text-brand hover:underline">
          {props.toProfile} →
        </a>
      </>
    );
  }
  if (state === "failed") {
    return (
      <>
        <h1 className="text-2xl font-bold tracking-tight">{props.fail}</h1>
        <a href={props.retryHref} className="font-medium text-brand hover:underline">
          {props.retryLabel} →
        </a>
      </>
    );
  }
  return (
    <p className="flex items-center gap-2 text-ink-soft">
      <span className="inline-block size-2 animate-pulse rounded-full bg-brand" aria-hidden />
      {state === "long" ? props.waitingLong : props.waiting}
    </p>
  );
}
