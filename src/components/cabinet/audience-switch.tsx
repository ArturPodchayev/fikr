"use client";

import { useSearchParams } from "next/navigation";
import { Link, usePathname } from "@/i18n/navigation";
import type { AudienceFilter } from "@/server/ai/audience";

/** Порядок в контроле: сначала частный случай, потом бизнес, потом всё вместе. */
const OPTIONS = ["retail", "business", "all"] as const satisfies readonly AudienceFilter[];

/**
 * Срез кабинета по сегменту клиента: физлица, юрлица или всё вместе. Выбор
 * живёт в URL (?aud=), поэтому ссылкой на срез можно поделиться и вернуться
 * по «назад». По умолчанию — сегмент сотрудника (business_members.default_audience).
 */
export function AudienceSwitch({
  current,
  labels,
  hint,
}: {
  current: AudienceFilter;
  labels: Record<AudienceFilter, string>;
  hint: string;
}) {
  const pathname = usePathname();
  const params = useSearchParams();

  const href = (value: AudienceFilter) => {
    const q = new URLSearchParams(params.toString());
    // Срез меняет выборку целиком: страница списка, выбранная ячейка карты и
    // сегмент «Конкурентов» от прошлого среза сюда не переносятся.
    for (const key of ["page", "cell", "seg", "period"]) q.delete(key);
    q.set("aud", value);
    return `${pathname}?${q.toString()}`;
  };

  return (
    <div
      data-tour="audience"
      role="group"
      aria-label={hint}
      className="flex items-center gap-0.5 rounded-[10px] border border-line bg-surface p-1"
    >
      {OPTIONS.map((value) => (
        <Link
          key={value}
          href={href(value)}
          aria-current={value === current ? "true" : undefined}
          className={`pr rounded-[14px] px-3 py-1.5 text-[13px] font-bold transition-colors ${
            value === current
              ? "bg-surface-soft text-foreground"
              : "text-ink-soft hover:bg-surface-soft hover:text-foreground"
          }`}
        >
          {labels[value]}
        </Link>
      ))}
    </div>
  );
}
