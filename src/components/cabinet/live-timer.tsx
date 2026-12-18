"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { timerLevel, type TimerLevel } from "@/server/cabinet/priority";

const LEVEL_CLASS: Record<TimerLevel, string> = {
  ok: "bg-stone-100 text-stone-700",
  warn: "bg-amber-100 text-amber-800",
  hot: "bg-orange-100 text-orange-800",
  critical: "bg-red-100 text-red-700",
};

/**
 * Тикающий таймер «без ответа 5 ч» с цветом по сроку, или «ответ за 2 ч».
 * `now` приходит с сервера, чтобы первый рендер совпал при гидрации.
 */
export function LiveTimer({
  createdAt,
  firstResponseAt,
  now,
}: {
  createdAt: string;
  firstResponseAt: string | null;
  now: number;
}) {
  const t = useTranslations("cabinet");
  const [current, setCurrent] = useState(now);
  const answered = firstResponseAt !== null;

  useEffect(() => {
    if (answered) return;
    const id = setInterval(() => setCurrent(Date.now()), 30_000);
    return () => clearInterval(id);
  }, [answered]);

  const start = new Date(createdAt).getTime();
  const format = (ms: number) => {
    const minutes = Math.floor(Math.max(0, ms) / 60_000);
    if (minutes < 1) return t("units.lessThanMinute");
    const d = Math.floor(minutes / 1440);
    const h = Math.floor((minutes % 1440) / 60);
    const m = minutes % 60;
    if (d) return [t("units.d", { n: d }), h ? t("units.h", { n: h }) : ""].join(" ").trim();
    if (h) return [t("units.h", { n: h }), m ? t("units.m", { n: m }) : ""].join(" ").trim();
    return t("units.m", { n: m });
  };

  if (answered) {
    return (
      <span className="inline-flex items-center rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-emerald-700">
        {t("timer.answeredIn", { time: format(new Date(firstResponseAt).getTime() - start) })}
      </span>
    );
  }
  const waiting = current - start;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-semibold whitespace-nowrap tabular-nums ${LEVEL_CLASS[timerLevel(waiting)]}`}
    >
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {t("timer.waiting", { time: format(waiting) })}
    </span>
  );
}
