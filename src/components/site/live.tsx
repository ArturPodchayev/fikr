"use client";

import {
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { usePathname, useRouter } from "next/navigation";

/*
 * «Живость» публичной ленты: общий секундный тикер, обновление раз в 20 с,
 * подсветка новых и только что решённых строк, набегающие цифры.
 * Всё видно без JS: сервер отдаёт итоговый текст, клиент только оживляет его.
 */

function reducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/* --- Один тикер на страницу вместо интервала в каждой строке --- */

const listeners = new Set<() => void>();
let tick = 0;
let timer: ReturnType<typeof setInterval> | null = null;

function startTimer() {
  if (timer || document.hidden) return;
  timer = setInterval(() => {
    tick = Date.now();
    listeners.forEach((fn) => fn());
  }, 1000);
}

function stopTimer() {
  if (timer) clearInterval(timer);
  timer = null;
}

function onVisibility() {
  if (document.hidden) {
    stopTimer();
    return;
  }
  tick = Date.now();
  startTimer();
  listeners.forEach((fn) => fn());
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  if (listeners.size === 1) {
    document.addEventListener("visibilitychange", onVisibility);
    startTimer();
  }
  return () => {
    listeners.delete(fn);
    if (listeners.size === 0) {
      document.removeEventListener("visibilitychange", onVisibility);
      stopTimer();
    }
  };
}

const noop = () => () => {};

/**
 * Текущее время с шагом в секунду, или null на сервере и при гидрации:
 * тогда вызывающий берёт `now` с сервера, и первый рендер совпадает.
 */
export function useSecondTick(enabled: boolean): number | null {
  return useSyncExternalStore(
    enabled ? subscribe : noop,
    () => {
      if (!enabled) return null;
      // Снимок должен быть стабильным между вызовами: время фиксируем один раз до первого тика.
      if (!tick) tick = Date.now();
      return tick;
    },
    () => null,
  );
}

/* --- Обновление ленты --- */

const REFRESH_MS = 20_000;
/** Когда последний раз обновили ленту: строки, смонтированные сразу после, — новые. */
let refreshedAt = 0;
let refreshedPath = "";

/**
 * Раз в 20 с (или `every` мс), пока вкладка на экране, перезапрашивает серверную часть страницы.
 * Новые отзывы приходят сверху, решённые меняют статус на месте.
 */
export function LiveRefresh({ every = REFRESH_MS }: { every?: number } = {}) {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    let last = Date.now();
    const refresh = () => {
      last = Date.now();
      refreshedAt = last;
      refreshedPath = window.location.pathname;
      router.refresh();
    };
    const id = setInterval(() => {
      if (!document.hidden) refresh();
    }, every);
    const onShow = () => {
      if (!document.hidden && Date.now() - last >= every) refresh();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onShow);
      refreshedAt = 0;
    };
  }, [router, pathname, every]);

  return null;
}

function arrivedLive(): boolean {
  return (
    typeof window !== "undefined" &&
    refreshedAt > 0 &&
    Date.now() - refreshedAt < 5_000 &&
    refreshedPath === window.location.pathname
  );
}

/* --- Строка ленты --- */

type Flash = "new" | "ok" | null;

/**
 * Обёртка строки: новая строка въезжает сверху с подсветкой акцентом,
 * строка, которая только что получила ответ или «решено», вспыхивает зелёным.
 * При первой загрузке ничего не происходит.
 */
export function LiveRow({
  className,
  stage,
  children,
}: {
  className?: string;
  /** 0 — ждёт ответа, 1 — компания ответила, 2 — автор нажал «решено». */
  stage: number;
  children: ReactNode;
}) {
  const [flash, setFlash] = useState<Flash>(() => (arrivedLive() ? "new" : null));
  const [prevStage, setPrevStage] = useState(stage);
  if (prevStage !== stage) {
    setPrevStage(stage);
    if (stage > prevStage) setFlash("ok");
  }

  const cls = flash === "new" ? " live-new" : flash === "ok" ? " live-ok" : "";
  return (
    <article
      className={`${className ?? ""}${cls}`}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget && (e.animationName === "liveflash" || e.animationName === "liveok"))
          setFlash(null);
      }}
    >
      {children}
    </article>
  );
}

/* --- Набегающие цифры --- */

const COUNT_MS = 600;

/**
 * Число: на сервере и на первом экране сразу итог. Ниже экрана набегает от нуля,
 * когда блок появился; после обновления — от прежнего значения к новому.
 */
export function LiveCount({
  value,
  text,
  locale,
  options,
  className,
}: {
  value: number;
  text: string;
  locale: string;
  options?: Intl.NumberFormatOptions;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const last = useRef<number | null>(null);
  const [anim, setAnim] = useState<string | null>(null);
  const optionsKey = useMemo(() => JSON.stringify(options ?? {}), [options]);

  useEffect(() => {
    const el = ref.current;
    const from = last.current;
    last.current = value;
    if (!el || reducedMotion() || !Number.isFinite(value)) return;

    const format = new Intl.NumberFormat(locale, JSON.parse(optionsKey) as Intl.NumberFormatOptions);
    let raf = 0;
    let io: IntersectionObserver | undefined;
    const run = (start: number) => {
      const t0 = performance.now();
      const step = (now: number) => {
        const p = Math.min(1, (now - t0) / COUNT_MS);
        const eased = 1 - (1 - p) ** 3;
        setAnim(p === 1 ? null : format.format(Math.round(start + (value - start) * eased)));
        if (p < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    };

    if (from === null) {
      const r = el.getBoundingClientRect();
      const onScreen = r.top < window.innerHeight && r.bottom > 0;
      if (!onScreen && value !== 0 && typeof IntersectionObserver !== "undefined") {
        io = new IntersectionObserver(
          ([entry]) => {
            if (!entry?.isIntersecting) return;
            io?.disconnect();
            run(0);
          },
          { threshold: 0.3 },
        );
        io.observe(el);
      }
    } else if (from !== value) {
      run(from);
    }

    return () => {
      cancelAnimationFrame(raf);
      if (io) {
        io.disconnect();
        // Строгий режим перезапускает эффект: наблюдение должно начаться заново.
        if (from === null) last.current = null;
      }
    };
  }, [value, locale, optionsKey]);

  return (
    <span ref={ref} className={className}>
      {anim ?? text}
    </span>
  );
}
