"use client";

import { useState } from "react";
import { Link } from "@/i18n/navigation";
import { NavIcon } from "./nav-icon";
import type { NavSection } from "./shell";

/**
 * Пять разделов кабинета. Подложка активного пункта — один элемент, который
 * переезжает к нажатому разделу, пока грузится страница. Переключается
 * по клику, а не по завершении перехода: отклик сразу.
 * На телефоне — лента из пяти значков во всю ширину, без горизонтальной прокрутки.
 */
export function CabinetNav({
  sections,
  active,
  labels,
}: {
  sections: { key: NavSection; href: string }[];
  active: NavSection;
  labels: Record<string, string>;
}) {
  const [picked, setPicked] = useState<NavSection>(active);
  const index = Math.max(
    0,
    sections.findIndex((s) => s.key === picked),
  );

  return (
    <ul className="relative grid grid-cols-5 gap-1 lg:flex lg:flex-col lg:gap-1.5">
      {/*
        Подложка лежит под пунктами: на широком экране едет по вертикали,
        на узком у каждого пункта своя — лента слишком тесная для переезда.
      */}
      <li
        aria-hidden
        className="slider pointer-events-none absolute inset-y-0 left-0 hidden w-full rounded-2xl bg-brand-soft lg:block"
        style={{
          height: `calc((100% - ${(sections.length - 1) * 6}px) / ${sections.length})`,
          transform: `translateY(calc(${index} * (100% + 6px)))`,
        }}
      />
      {sections.map((s) => (
        <li key={s.key} className="min-w-0">
          <Link
            href={s.href}
            data-tour={`nav-${s.key}`}
            onClick={() => setPicked(s.key)}
            aria-current={s.key === active ? "page" : undefined}
            className={`relative flex min-h-13 flex-col items-center justify-center gap-1 rounded-2xl px-0.5 py-2 text-[10px] font-bold leading-tight transition-colors lg:min-h-0 lg:flex-row lg:justify-start lg:gap-2.5 lg:px-3.5 lg:py-2.5 lg:text-sm ${
              s.key === picked
                ? "bg-brand-soft text-accent lg:bg-transparent"
                : "text-ink-soft hover:bg-surface-soft hover:text-foreground"
            }`}
          >
            <NavIcon section={s.key} className="size-[18px] shrink-0" />
            <span className="w-full text-center lg:w-auto lg:text-left">{labels[s.key]}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
