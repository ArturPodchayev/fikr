"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";

/**
 * Движение без библиотек: вся анимация — CSS в globals.css, здесь только то,
 * что без JS не сделать. prefers-reduced-motion выключает оба компонента.
 */

function reducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Показывает элементы с классом .rv, когда они доходят до экрана, по одному разу.
 * Один наблюдатель на страницу вместо обёртки вокруг каждой карточки.
 */
export function RevealWatcher() {
  const pathname = usePathname();

  useEffect(() => {
    const show = (el: HTMLElement) => {
      el.dataset.in = "1";
    };
    if (reducedMotion() || typeof IntersectionObserver === "undefined") {
      document.querySelectorAll<HTMLElement>(".rv").forEach(show);
      return;
    }

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          show(entry.target as HTMLElement);
          io.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -6% 0px", threshold: 0.04 },
    );

    let queued = 0;
    const scan = () => {
      queued = 0;
      document.querySelectorAll<HTMLElement>(".rv:not([data-in])").forEach((el) => io.observe(el));
    };
    scan();

    // Карточки приезжают и после первого рендера (Suspense, переходы) — пересматриваем.
    const mo = new MutationObserver(() => {
      if (queued) return;
      queued = requestAnimationFrame(scan);
    });
    mo.observe(document.body, { childList: true, subtree: true });

    return () => {
      if (queued) cancelAnimationFrame(queued);
      mo.disconnect();
      io.disconnect();
    };
  }, [pathname]);

  return null;
}

const COUNT_MS = 600;

/**
 * Цифра, набегающая от нуля. На сервере и до запуска показывает итоговое
 * значение целиком: без JS и при reduced-motion ничего не меняется.
 */
export function CountUp({
  value,
  text,
  locale,
  options,
  className,
  as: Tag = "span",
}: {
  value: number;
  /** Готовая строка для сервера и запасного пути. */
  text: string;
  locale: string;
  options?: Intl.NumberFormatOptions;
  className?: string;
  /** Внутри SVG нужен tspan: span там не отрисуется. */
  as?: "span" | "tspan";
}) {
  const [shown, setShown] = useState(text);
  // Пришло новое значение — показываем его сразу, анимацию начнёт эффект.
  const [lastText, setLastText] = useState(text);
  if (lastText !== text) {
    setLastText(text);
    setShown(text);
  }
  // Объект опций приходит новым на каждый рендер — сравниваем по содержимому.
  const optionsKey = useMemo(() => JSON.stringify(options ?? {}), [options]);

  useEffect(() => {
    if (reducedMotion() || !Number.isFinite(value) || value === 0) return;
    const format = new Intl.NumberFormat(locale, JSON.parse(optionsKey) as Intl.NumberFormatOptions);
    const start = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / COUNT_MS);
      // ease-out: быстро в начале, спокойно в конце.
      const eased = 1 - (1 - p) ** 3;
      setShown(p === 1 ? text : format.format(value * eased));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, text, locale, optionsKey]);

  return <Tag className={className}>{shown}</Tag>;
}
