"use client";

import posthog from "posthog-js";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { BrandLogo } from "@/components/brand-logo";
import { withWebApp } from "@/components/site/tma-bridge";
import { useIsTma, useTmaMainButton } from "@/components/site/tma-main";

/** Онбординг пройден: localStorage этого устройства + CloudStorage Telegram (на всех устройствах). */
const KEY = "fikr_onboarded";
/** Кнопка «Как это работает» в профиле открывает онбординг снова. */
export const REPLAY_EVENT = "fikr:onboarding";

const listeners = new Set<() => void>();
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function readDone(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}
function markDone(): void {
  try {
    localStorage.setItem(KEY, "1");
  } catch {
    // Приватный режим: останется CloudStorage.
  }
  for (const listener of listeners) listener();
}

function capture(event: string, props: Record<string, unknown>): void {
  if ((posthog as unknown as { __loaded?: boolean }).__loaded) posthog.capture(event, props);
}

export interface OnboardingLabels {
  skip: string;
  next: string;
  start: string;
  progress: string;
  slides: { title: string; text: string }[];
  demo: {
    bank: string;
    text: string;
    reply: string;
    ai: string;
    timer: string;
    resolved: string;
    thanks: string;
  };
}

/**
 * Три коротких экрана при первом входе: что такое fikrhaq → банк отвечает, AI
 * проверяет → «решено» отмечаете вы. Листаются пальцем (scroll-snap), есть «Пропустить»,
 * дальше ведёт MainButton Telegram. Пройденный онбординг больше не показывается.
 */
export function TmaOnboarding({ labels }: { labels: OnboardingLabels }) {
  const done = useSyncExternalStore(subscribe, readDone, () => true);
  // Локальной отметки нет — спрашиваем CloudStorage: вдруг уже видели на другом устройстве.
  const [cloud, setCloud] = useState<"pending" | "seen" | "new">("pending");
  const [replay, setReplay] = useState(false);
  const [closing, setClosing] = useState(false);
  const [index, setIndex] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const isTma = useIsTma();
  const total = labels.slides.length;
  const last = index === total - 1;

  useEffect(() => {
    if (done) return;
    let settled = false;
    const settle = (seen: boolean) => {
      if (settled) return;
      settled = true;
      if (seen) markDone();
      setCloud(seen ? "seen" : "new");
    };
    const timer = window.setTimeout(() => settle(false), 900);
    withWebApp((tg) => {
      const storage = tg.CloudStorage;
      if (!storage) return settle(false);
      try {
        storage.getItem(KEY, (error, value) => settle(!error && value === "1"));
      } catch {
        settle(false);
      }
    });
    return () => window.clearTimeout(timer);
  }, [done]);

  useEffect(() => {
    const onReplay = () => {
      setIndex(0);
      setClosing(false);
      setReplay(true);
    };
    window.addEventListener(REPLAY_EVENT, onReplay);
    return () => window.removeEventListener(REPLAY_EVENT, onReplay);
  }, []);

  const open = replay || (!done && cloud === "new");

  // Под онбордингом страница не прокручивается.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  useEffect(() => {
    if (open && !replay) capture("tma_onboarding_started", {});
  }, [open, replay]);

  const finish = useCallback(
    (skipped: boolean) => {
      capture(skipped ? "tma_onboarding_skipped" : "tma_onboarding_completed", { step: index + 1, replay });
      withWebApp((tg) => {
        try {
          tg.CloudStorage?.setItem(KEY, "1");
        } catch {
          // Хватит localStorage.
        }
      });
      setClosing(true);
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.setTimeout(
        () => {
          markDone();
          setReplay(false);
          setClosing(false);
        },
        reduce ? 0 : 200,
      );
    },
    [index, replay],
  );

  const goTo = useCallback((i: number) => {
    const el = track.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: i * el.clientWidth, behavior: reduce ? "auto" : "smooth" });
    setIndex(i);
  }, []);

  const next = useCallback(() => (last ? finish(false) : goTo(index + 1)), [last, finish, goTo, index]);

  useTmaMainButton(open && isTma ? { label: last ? labels.start : labels.next, onClick: next } : null);

  if (!open) return null;

  const onScroll = () => {
    const el = track.current;
    if (!el || !el.clientWidth) return;
    const i = Math.round(el.scrollLeft / el.clientWidth);
    if (i !== index) setIndex(Math.max(0, Math.min(total - 1, i)));
  };

  const pictures: ReactNode[] = [<PictureWrite key="1" demo={labels.demo} />, <PictureReply key="2" demo={labels.demo} />, <PictureResolved key="3" demo={labels.demo} />];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={labels.slides[0]?.title}
      data-closing={closing ? "" : undefined}
      className="tma-sheet fixed inset-0 z-50 flex flex-col bg-background"
      style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="flex h-12 items-center justify-between px-4">
        <BrandLogo className="text-lg" />
        <button
          type="button"
          onClick={() => finish(true)}
          className={`pr -mr-2 h-11 rounded-[10px] px-3 text-sm font-semibold text-ink-faint ${last ? "invisible" : ""}`}
        >
          {labels.skip}
        </button>
      </div>

      <div
        ref={track}
        onScroll={onScroll}
        className="tma-slides flex flex-1 snap-x snap-mandatory overflow-x-auto"
      >
        {labels.slides.map((slide, i) => (
          <section
            key={slide.title}
            aria-hidden={i !== index}
            className="flex w-full flex-none snap-center snap-always flex-col justify-center gap-7 px-6 pb-4"
          >
            {/* Активный экран перемонтируется — его картинка собирается заново. */}
            <div key={i === index ? `on${i}` : `off${i}`} className="grid min-h-[220px] place-items-center">
              {pictures[i]}
            </div>
            <div className="flex flex-col gap-2.5 text-center">
              <h2 className="text-balance text-[26px] font-extrabold leading-tight tracking-[-0.03em]">{slide.title}</h2>
              <p className="mx-auto max-w-[34ch] text-pretty text-[15px] leading-relaxed text-ink-soft">{slide.text}</p>
            </div>
          </section>
        ))}
      </div>

      <div className="flex flex-col items-center gap-4 px-6 pb-5 pt-2">
        <div role="group" className="flex items-center gap-1.5" aria-label={labels.progress.replace("{n}", String(index + 1)).replace("{total}", String(total))}>
          {labels.slides.map((slide, i) => (
            <button
              key={slide.title}
              type="button"
              aria-label={String(i + 1)}
              aria-current={i === index ? "step" : undefined}
              onClick={() => goTo(i)}
              className="grid h-6 place-items-center px-0.5"
            >
              <span
                className={`block h-1.5 rounded-full transition-all duration-300 ${
                  i === index ? "w-5 bg-accent" : "w-1.5 bg-line-strong"
                }`}
              />
            </button>
          ))}
        </div>
        {/* Вне Telegram MainButton нет — своя кнопка. */}
        {isTma ? null : (
          <button
            type="button"
            onClick={next}
            className="pr h-12 w-full max-w-sm rounded-[12px] bg-primary text-[15px] font-semibold text-primary-ink"
          >
            {last ? labels.start : labels.next}
          </button>
        )}
      </div>
    </div>
  );
}

/* --- Картинки экранов: мини-макеты из тех же токенов, без растровой графики. --- */

type Demo = OnboardingLabels["demo"];

function Card({ children, className = "", delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  return (
    <div
      className={`tma-pop rounded-[16px] bg-surface p-3.5 shadow-[0_6px_24px_rgb(0_0_0/0.08)] ${className}`}
      style={{ animationDelay: `${delay}ms` }}
    >
      {children}
    </div>
  );
}

function PictureWrite({ demo }: { demo: Demo }) {
  return (
    <div className="tma-float flex w-full max-w-[290px] flex-col gap-2.5">
      <Card>
        <div className="flex items-center gap-2.5">
          <span aria-hidden className="grid size-8 place-items-center rounded-full bg-avatar text-sm font-semibold">
            {demo.bank.charAt(0)}
          </span>
          <span className="text-sm font-semibold">{demo.bank}</span>
        </div>
        <p className="mt-2.5 text-[14px] leading-snug text-ink-soft">{demo.text}</p>
      </Card>
      <Card delay={160} className="flex items-center gap-3 self-end">
        <span aria-hidden className="grid size-9 place-items-center rounded-full bg-primary text-primary-ink">
          <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <rect x="9" y="3" width="6" height="11" rx="3" />
            <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
          </svg>
        </span>
        <span aria-hidden className="flex h-6 items-center gap-[3px]">
          {[8, 14, 20, 12, 18, 9, 15, 11, 6].map((h, i) => (
            <span key={i} className="w-[3px] rounded-full bg-accent/70" style={{ height: h }} />
          ))}
        </span>
        <span className="text-xs font-semibold tabular-nums text-ink-faint">0:12</span>
      </Card>
    </div>
  );
}

function PictureReply({ demo }: { demo: Demo }) {
  return (
    <div className="tma-float flex w-full max-w-[290px] flex-col gap-2.5">
      <Card className="self-start">
        <p className="text-xs font-semibold text-ink-faint">{demo.bank}</p>
        <p className="mt-1 text-[14px] leading-snug">{demo.reply}</p>
      </Card>
      <div className="flex flex-wrap gap-2 self-start">
        <span
          className="tma-pop inline-flex items-center gap-1.5 rounded-full bg-ok-soft px-3 py-1.5 text-[13px] font-semibold text-ok"
          style={{ animationDelay: "180ms" }}
        >
          <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M8 1.8 9.4 6.6 14.2 8 9.4 9.4 8 14.2 6.6 9.4 1.8 8 6.6 6.6Z" />
          </svg>
          AI · {demo.ai}
        </span>
        <span
          className="tma-pop inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-[13px] font-semibold text-ink-soft shadow-[0_2px_10px_rgb(0_0_0/0.06)]"
          style={{ animationDelay: "320ms" }}
        >
          <span aria-hidden className="size-1.5 rounded-full bg-ok" />
          {demo.timer}
        </span>
      </div>
    </div>
  );
}

function PictureResolved({ demo }: { demo: Demo }) {
  return (
    <div className="tma-float flex w-full max-w-[290px] flex-col items-center gap-4">
      <span className="tma-pop grid size-20 place-items-center rounded-full bg-ok-soft text-ok">
        <svg viewBox="0 0 24 24" className="size-10" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="m5 12.5 4.5 4.5L19 7.5" />
        </svg>
      </span>
      <Card delay={160} className="w-full">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold text-ok">{demo.resolved}</span>
          <span aria-hidden className="flex gap-0.5 text-accent">
            {Array.from({ length: 5 }, (_, i) => (
              <svg key={i} viewBox="0 0 16 16" className="size-3.5" fill="currentColor">
                <path d="M8 1.5l1.9 4.1 4.4.5-3.3 3 .9 4.4L8 11.3l-3.9 2.2.9-4.4-3.3-3 4.4-.5z" />
              </svg>
            ))}
          </span>
        </div>
        <p className="mt-1.5 text-[14px] leading-snug text-ink-soft">{demo.thanks}</p>
      </Card>
    </div>
  );
}
