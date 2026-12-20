"use client";

import { type CSSProperties, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { CompanyLogo } from "@/components/site/company-logo";
import { ComplaintTimer } from "@/components/site/complaint-timer";
import { LiveRow, useSecondTick } from "@/components/site/live";
import { Link } from "@/i18n/navigation";
import type { PulseBank, PulseEvent } from "@/server/public/pulse";
import { pulseState } from "@/server/public/pulse-state";

/*
 * «Пульс рынка» — экран для сцены. Всё, что здесь видно, сервер отдаёт готовым
 * текстом; клиент только оживляет: плитка вспыхивает, когда в неё прилетел отзыв,
 * и зеленеет, когда банк ответил. Анимации — только transform и opacity (globals.css, .pulse-*).
 */

/* --- Счётчик-одометр: цифры прокручиваются лентой, без JS тоже (чистый CSS) --- */

const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

/**
 * Разряды через тонкий пробел вручную: Intl для uz на сервере (Node) и в браузере
 * группирует по-разному (запятая против пробела) — гидрация бы не совпала.
 */
export function groupDigits(value: number): string {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, "\u2009");
}

export function Odometer({ value, className }: { value: number; className?: string }) {
  const text = groupDigits(value);
  const chars = [...text];
  return (
    <span className={`odo ${className ?? ""}`}>
      <span className="sr-only">{text}</span>
      <span aria-hidden className="inline-flex">
        {chars.map((ch, i) => {
          // Ключ — позиция с конца: новый разряд добавляется слева, остальные ленты не пересоздаются.
          const key = chars.length - i;
          const d = DIGITS.indexOf(ch);
          if (d < 0) {
            return (
              <span key={key} className="odo-sep">
                {ch}
              </span>
            );
          }
          return (
            <span key={key} className="odo-d">
              <span
                className="odo-s"
                style={{ transform: `translateY(${-d * 10}%)`, animationDelay: `${(chars.length - i) * 70}ms` }}
              >
                {DIGITS.map((n) => (
                  <span key={n}>{n}</span>
                ))}
              </span>
            </span>
          );
        })}
      </span>
    </span>
  );
}


/* --- Часы Ташкента в шапке --- */

const clockFormat = new Intl.DateTimeFormat("ru-RU", {
  timeZone: "Asia/Tashkent",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

export function PulseClock({ now }: { now: number }) {
  const live = useSecondTick(true);
  return <span className="tabular-nums">{clockFormat.format(live ?? now)}</span>;
}

/* --- Сетка банков --- */

type Flash = { kind: "hit" | "ok"; n: number } | null;

function BankTile({ bank, now, index }: { bank: PulseBank; now: number; index: number }) {
  const t = useTranslations("web.pulse");
  const state = pulseState(bank, now);

  // Изменения между обновлениями: прилетел отзыв — вспышка, банк ответил — зелёная волна.
  const [prev, setPrev] = useState({ cases: bank.cases, state });
  const [flash, setFlash] = useState<Flash>(null);
  if (prev.cases !== bank.cases || prev.state !== state) {
    const kind =
      bank.cases > prev.cases ? "hit" : state === "answered" && prev.state !== "answered" ? "ok" : null;
    setPrev({ cases: bank.cases, state });
    if (kind) setFlash({ kind, n: (flash?.n ?? 0) + 1 });
  }

  const negShare = bank.market > 0 ? bank.marketNegative / bank.market : 0;

  return (
    <Link
      href={`/company/${bank.slug}`}
      data-state={state}
      className="pulse-tile"
      style={{ "--i": index } as CSSProperties}
    >
      <span aria-hidden className="pulse-wash" />
      {flash ? (
        <span
          key={`${flash.kind}-${flash.n}`}
          aria-hidden
          className={flash.kind === "hit" ? "pulse-hit" : "pulse-okwave"}
          onAnimationEnd={() => setFlash(null)}
        />
      ) : null}

      <span className="relative flex min-w-0 items-center gap-2.5">
        <CompanyLogo src={bank.logoUrl} name={bank.name} size={30} />
        <span className="min-w-0 truncate text-[15px] font-semibold leading-tight tracking-[-0.01em]">
          {bank.name}
        </span>
      </span>

      <span className="relative mt-auto flex flex-col gap-1.5">
        <span className="pulse-label">
          <span aria-hidden className="pulse-dot" />
          {t(`state.${state}`)}
        </span>
        {state === "silent" || state === "waiting" ? (
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <ComplaintTimer createdAt={bank.oldestOpenAt ?? new Date(now).toISOString()} firstResponseAt={null} now={now} />
            {bank.open > 1 ? <span className="text-[12px] text-ink-faint">{t("openMore", { n: bank.open })}</span> : null}
          </span>
        ) : state === "answered" ? (
          <span className="text-[13px] text-ink-soft">
            {t("casesLine", { cases: bank.cases, resolved: bank.resolved })}
          </span>
        ) : (
          <span className="text-[13px] text-ink-faint">
            {bank.market > 0 ? t("marketLine", { n: bank.market }) : t("noData")}
          </span>
        )}
      </span>

      {/* Доля негатива в сторах — тонкая шкала по низу плитки. */}
      {bank.market > 0 ? (
        <span aria-hidden className="pulse-heat">
          <span style={{ transform: `scaleX(${negShare.toFixed(3)})` }} />
        </span>
      ) : null}
    </Link>
  );
}

export function PulseGrid({ banks, now }: { banks: PulseBank[]; now: number }) {
  return (
    <div className="pulse-grid">
      {banks.map((bank, i) => (
        <BankTile key={bank.id} bank={bank} now={now} index={i} />
      ))}
      {/* Луч «радара» проходит по сетке. */}
      <span aria-hidden className="pulse-sweep" />
    </div>
  );
}

/* --- Цифры героя --- */

export function PulseNumbers({
  analyzed,
  ours,
  waiting,
  answered,
  resolved,
  silentBanks,
}: {
  analyzed: number;
  ours: number;
  waiting: number;
  answered: number;
  resolved: number;
  silentBanks: number;
}) {
  const t = useTranslations("web.pulse");
  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0">
        <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-ink-faint">{t("analyzed")}</p>
        <Odometer value={analyzed} className="pulse-big" />
        <p className="mt-1.5 max-w-[64ch] text-[14px] leading-snug text-ink-soft">{t("analyzedHint", { ours })}</p>
      </div>
      <dl className="grid grid-cols-2 gap-x-8 gap-y-4 sm:grid-cols-4">
        <PulseStat label={t("statWaiting")} value={waiting} tone="warn" />
        <PulseStat label={t("statAnswered")} value={answered} />
        <PulseStat label={t("statResolved")} value={resolved} tone="ok" />
        <PulseStat label={t("statSilent")} value={silentBanks} tone="danger" />
      </dl>
    </div>
  );
}

function PulseStat({ label, value, tone }: { label: string; value: number; tone?: "warn" | "ok" | "danger" }) {
  const color = tone === "warn" ? "text-warn" : tone === "ok" ? "text-ok" : tone === "danger" ? "text-danger" : "text-foreground";
  return (
    <div className="flex flex-col-reverse gap-1">
      <dt className="text-[13px] leading-tight text-ink-soft">{label}</dt>
      <dd className={`text-[40px] font-bold leading-none tracking-[-0.03em] ${color}`}>
        <Odometer value={value} />
      </dd>
    </div>
  );
}

/* --- «Только что»: последние отзывы и всплывающая карточка нового --- */

/** Столько последних отзывов помещается в колонку на проекторе 1920×1080 рядом с QR. */
const EVENTS_SHOWN = 4;

export function PulseEvents({ events, now }: { events: PulseEvent[]; now: number }) {
  const t = useTranslations("web.pulse");
  if (events.length === 0) return <p className="text-[15px] text-ink-soft">{t("eventsEmpty")}</p>;
  return (
    <div className="flex flex-col">
      {events.slice(0, EVENTS_SHOWN).map((e) => (
        <LiveRow
          key={e.number}
          stage={e.resolved ? 2 : e.firstResponseAt ? 1 : 0}
          className="relative border-t border-line py-3 first:border-t-0"
        >
          <Link href={`/c/${e.number}`} className="flex flex-col gap-1.5">
            <span className="flex items-baseline justify-between gap-3">
              <span className="truncate text-[14px] font-semibold">{e.companyName}</span>
              {e.kind === "thanks" ? (
                <span className="flex-none text-[12px] font-semibold text-ok">{t("thanks")}</span>
              ) : null}
            </span>
            <span className="line-clamp-2 text-[14px] leading-snug text-ink-soft">{e.text}</span>
            {e.kind === "case" ? (
              <span>
                <ComplaintTimer createdAt={e.createdAt} firstResponseAt={e.firstResponseAt} now={now} />
              </span>
            ) : null}
          </Link>
        </LiveRow>
      ))}
    </div>
  );
}

/**
 * Новый отзыв пришёл, пока экран открыт: большая карточка всплывает над сеткой,
 * экран коротко вспыхивает, через несколько секунд карточка уходит.
 * При первой загрузке ничего не показывается.
 */
/** Столько держится карточка нового отзыва — совпадает с анимацией .pulse-toast. */
const TOAST_MS = 6_500;

export function PulseIncoming({ events }: { events: PulseEvent[] }) {
  const t = useTranslations("web.pulse");
  const top = events[0];
  const [seen, setSeen] = useState(top?.number ?? 0);
  const [shown, setShown] = useState<PulseEvent | null>(null);
  if (top && top.number > seen) {
    setSeen(top.number);
    setShown(top);
  }
  // Карточка уходит по таймеру, а не по концу анимации: при reduced-motion анимации нет.
  useEffect(() => {
    if (!shown) return;
    const id = setTimeout(() => setShown(null), TOAST_MS);
    return () => clearTimeout(id);
  }, [shown]);
  if (!shown) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center p-6" aria-live="polite">
      <span aria-hidden className="pulse-screenflash" />
      <div
        key={shown.number}
        className="pulse-toast w-full max-w-2xl rounded-3xl border border-line-strong bg-surface p-8 shadow-[var(--shadow-raised-v)]"
      >
        <p className="flex items-center gap-2 text-[13px] font-bold uppercase tracking-[0.14em] text-accent">
          <span aria-hidden className="pulse-livedot" />
          {shown.kind === "thanks" ? t("incomingThanks") : t("incoming")}
        </p>
        <p className="mt-3 text-[34px] font-extrabold leading-tight tracking-[-0.03em]">{shown.companyName}</p>
        <p className="mt-2 line-clamp-3 text-[20px] leading-snug text-ink-soft">{shown.text}</p>
      </div>
    </div>
  );
}

