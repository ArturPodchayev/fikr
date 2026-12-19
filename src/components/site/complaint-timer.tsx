"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { formatDurationWith } from "@/lib/duration";

/**
 * «без ответа 2 ч 15 мин» (тикает) или «ответ за 3 ч».
 * `now` приходит с сервера, чтобы первый рендер совпал при гидрации.
 */
export function ComplaintTimer({
  createdAt,
  firstResponseAt,
  now,
}: {
  createdAt: string;
  firstResponseAt: string | null;
  now: number;
}) {
  const t = useTranslations("web.timer");
  const tu = useTranslations("web.units");
  const [current, setCurrent] = useState(now);
  const answered = firstResponseAt !== null;

  useEffect(() => {
    if (answered) return;
    const id = setInterval(() => setCurrent(Date.now()), 15_000);
    return () => clearInterval(id);
  }, [answered]);

  const start = new Date(createdAt).getTime();
  if (answered) {
    const time = formatDurationWith(tu, new Date(firstResponseAt).getTime() - start);
    return (
      <span className="inline-flex flex-none items-center gap-1.5 whitespace-nowrap text-sm font-medium text-emerald-700">
        <span aria-hidden className="size-2 rounded-full bg-emerald-500" />
        {t("answeredIn", { time })}
      </span>
    );
  }

  const time = formatDurationWith(tu, current - start);
  return (
    <span className="inline-flex flex-none items-center gap-1.5 whitespace-nowrap text-sm font-medium text-amber-700">
      <span aria-hidden className="relative flex size-2">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-amber-400 opacity-75" />
        <span className="relative inline-flex size-2 rounded-full bg-amber-500" />
      </span>
      {t("waiting", { time })}
    </span>
  );
}
