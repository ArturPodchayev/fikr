"use client";

import { useState } from "react";
import { Link } from "@/i18n/navigation";
import { NavIcon } from "./nav-icon";
import type { NavSection } from "./shell";

/**
 * Пять разделов кабинета. Активный пункт — подложка `bg-surface-soft` и 600,
 * без левой цветной полосы и без едущего индикатора: меню не аттракцион.
 * Подсветка переключается по клику, а не по завершении перехода: отклик сразу.
 * На телефоне — лента из пяти значков во всю ширину, без горизонтальной прокрутки.
 */
export function CabinetNav({
  sections,
  active,
  labels,
  counts,
}: {
  sections: { key: NavSection; href: string }[];
  active: NavSection;
  labels: Record<string, string>;
  /** Горящие по разделу — красным чипом справа. Ноль не печатаем. */
  counts?: Partial<Record<NavSection, number>>;
}) {
  const [picked, setPicked] = useState<NavSection>(active);

  return (
    <ul className="grid grid-cols-4 gap-1 lg:flex lg:flex-col lg:gap-0.5">
      {sections.map((s) => {
        const burning = counts?.[s.key] ?? 0;
        return (
          <li key={s.key} className="min-w-0">
            <Link
              href={s.href}
              data-tour={`nav-${s.key}`}
              onClick={() => setPicked(s.key)}
              aria-current={s.key === active ? "page" : undefined}
              className={`flex min-h-13 flex-col items-center justify-center gap-1 rounded-[10px] px-0.5 py-2 text-[10px] leading-tight transition-colors lg:min-h-0 lg:flex-row lg:justify-start lg:gap-2.5 lg:px-3 lg:py-2.5 lg:text-sm ${
                s.key === picked
                  ? "bg-surface-soft font-semibold text-foreground"
                  : "font-medium text-ink-soft hover:bg-surface-soft hover:text-foreground"
              }`}
            >
              <NavIcon section={s.key} className="size-[18px] shrink-0" />
              <span className="w-full text-center lg:w-auto lg:flex-1 lg:text-left">
                {labels[s.key]}
              </span>
              {burning > 0 ? (
                <span className="hidden shrink-0 rounded-full bg-danger-soft px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-danger lg:block">
                  {burning}
                </span>
              ) : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
