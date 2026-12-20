"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { formatDurationWith, HOUR_MS } from "@/lib/duration";
import { useSecondTick } from "./live";

const DAY_MS = 24 * 60 * 60_000;
const MARK = "\u2063";

/**
 * «без ответа 2 ч 15 мин 07 с» (тикает каждую секунду) или «ответ за 3 ч».
 * `now` приходит с сервера: первый рендер без секунд совпадает при гидрации,
 * секунды появляются уже на клиенте. Дольше суток — без секунд.
 */
export function ComplaintTimer({
  createdAt,
  firstResponseAt,
  now,
  compactOnPhone = false,
}: {
  createdAt: string;
  firstResponseAt: string | null;
  now: number;
  /** Строка ленты: на телефоне дольше часа — без секунд, чтобы чип не съедал название компании. */
  compactOnPhone?: boolean;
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
  let base = formatDurationWith(tu, elapsed);
  let seconds: string | null = null;
  if (live !== null && elapsed < DAY_MS) {
    const s = tu("s", { n: String(Math.floor(elapsed / 1000) % 60).padStart(2, "0") });
    if (elapsed < 60_000) base = s;
    else seconds = s;
  }
  const hideSecondsOnPhone = compactOnPhone && elapsed >= HOUR_MS;
  // Метка-разделитель: секунды встают ровно туда, где в переводе стоит {time}.
  const [before, after = ""] = t("waiting", { time: `${base}${MARK}` }).split(MARK);
  return (
    // tabular-nums только здесь: секунды меняются каждый тик, и чип не должен дрожать по ширине.
    <span className="inline-flex flex-none items-center gap-1.5 whitespace-nowrap rounded-full bg-warn-soft px-2.5 py-1 text-[13px] font-semibold tabular-nums text-warn">
      <span aria-hidden className="size-1.5 rounded-full bg-warn" />
      <span>
        {before}
        {seconds ? <span className={hideSecondsOnPhone ? "max-sm:hidden" : undefined}>{` ${seconds}`}</span> : null}
        {after}
      </span>
    </span>
  );
}
