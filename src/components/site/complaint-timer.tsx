"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { formatDurationWith } from "@/lib/duration";
import { useSecondTick } from "./live";

const DAY_MS = 24 * 60 * 60_000;

/**
 * «без ответа 2 ч 15 мин 07 с» (тикает каждую секунду) или «ответ за 3 ч».
 * `now` приходит с сервера: первый рендер без секунд совпадает при гидрации,
 * секунды появляются уже на клиенте. Дольше суток — без секунд.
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
  const answered = firstResponseAt !== null;
  const live = useSecondTick(!answered);

  // Ответ пришёл, пока страница открыта: точка один раз пульсирует.
  const [prevAnswered, setPrevAnswered] = useState(answered);
  const [justAnswered, setJustAnswered] = useState(false);
  if (prevAnswered !== answered) {
    setPrevAnswered(answered);
    setJustAnswered(answered);
  }

  const start = new Date(createdAt).getTime();
  if (answered) {
    const time = formatDurationWith(tu, new Date(firstResponseAt).getTime() - start);
    return (
      <span className="inline-flex flex-none items-center gap-1.5 whitespace-nowrap rounded-full bg-ok-soft px-2.5 py-1 text-[13px] font-semibold text-ok">
        <span aria-hidden className={`size-1.5 rounded-full bg-ok${justAnswered ? " live-dot" : ""}`} />
        {t("answeredIn", { time })}
      </span>
    );
  }

  const elapsed = Math.max(0, (live ?? now) - start);
  let time: string;
  if (live !== null && elapsed < DAY_MS) {
    const seconds = tu("s", { n: String(Math.floor(elapsed / 1000) % 60).padStart(2, "0") });
    time = elapsed < 60_000 ? seconds : `${formatDurationWith(tu, elapsed)} ${seconds}`;
  } else {
    time = formatDurationWith(tu, elapsed);
  }
  return (
    // tabular-nums только здесь: секунды меняются каждый тик, и чип не должен дрожать по ширине.
    <span className="inline-flex flex-none items-center gap-1.5 whitespace-nowrap rounded-full bg-warn-soft px-2.5 py-1 text-[13px] font-semibold tabular-nums text-warn">
      <span aria-hidden className="size-1.5 rounded-full bg-warn" />
      {t("waiting", { time })}
    </span>
  );
}
