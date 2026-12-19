"use client";

import { useState } from "react";
import { Link } from "@/i18n/navigation";
import { NavIcon } from "./nav-icon";
import type { CabinetSection } from "./shell";

/**
 * Разделы кабинета. Подложка активного пункта — один элемент, который
 * переезжает к нажатому разделу, пока грузится страница. Переключается
 * по клику, а не по завершении перехода: отклик сразу.
 */
export function CabinetNav({
  sections,
  active,
  labels,
}: {
  sections: { key: CabinetSection; href: string }[];
  active: CabinetSection;
  labels: Record<string, string>;
}) {
  const [picked, setPicked] = useState<CabinetSection>(active);
  const index = Math.max(
    0,
    sections.findIndex((s) => s.key === picked),
  );

  return (
    <ul className="relative flex gap-1 overflow-x-auto lg:flex-col lg:gap-1.5 lg:overflow-visible">
      {/*
        Подложка лежит под пунктами: на широком экране едет по вертикали,
        на узком — по горизонтали вместе с лентой разделов.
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
        <li key={s.key} className="shrink-0">
          <Link
            href={s.href}
            onClick={() => setPicked(s.key)}
            aria-current={s.key === active ? "page" : undefined}
            className={`relative flex items-center gap-2.5 rounded-2xl px-3 py-2.5 text-sm font-bold transition-colors lg:px-3.5 ${
              s.key === picked
                ? "text-brand lg:bg-transparent"
                : "text-ink-soft hover:bg-surface-soft hover:text-foreground"
            } ${s.key === picked ? "bg-brand-soft lg:bg-transparent" : ""}`}
          >
            <NavIcon section={s.key} className="size-[18px] shrink-0" />
            <span className="whitespace-nowrap">{labels[s.key]}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
