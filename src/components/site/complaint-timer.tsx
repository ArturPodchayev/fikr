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
      <span className="inline-flex flex-none items-center gap-1.5 whitespace-nowrap rounded-full bg-ok-soft px-2.5 py-1 text-[13px] font-semibold text-ok">
        <span aria-hidden className="size-1.5 rounded-full bg-ok" />
        {t("answeredIn", { time })}
      </span>
    );
  }

  const time = formatDurationWith(tu, current - start);
  return (
    <span className="inline-flex flex-none items-center gap-1.5 whitespace-nowrap rounded-full bg-warn-soft px-2.5 py-1 text-[13px] font-semibold text-warn">
      <span aria-hidden className="size-1.5 rounded-full bg-warn" />
      {t("waiting", { time })}
    </span>
  );
}
