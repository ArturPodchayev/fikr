import type { CSSProperties } from "react";
import { useTranslations } from "next-intl";
import type { ComplaintStatus } from "@/server/public/complaints";

/*
 * Токены v4 (globals.css): заливка орхидеей — только под белым текстом,
 * текстовый акцент — --accent. Поэтому «есть ответ» = brand-soft + accent,
 * а не brand-strong (он на тёмном даёт 2.15:1).
 */
const STYLES: Record<ComplaintStatus, string> = {
  new: "bg-white/[0.10] text-ink-soft",
  in_progress: "bg-warn-soft text-warn",
  answered: "bg-brand-soft text-accent",
  resolved: "bg-ok text-primary-ink",
  not_resolved: "bg-danger-soft text-danger",
  escalated: "bg-danger-soft text-danger",
};

/** Плашка демо-данных: выдуманная жалоба не должна выглядеть настоящей. */
export function DemoBadge() {
  const t = useTranslations("web.demo");
  return (
    <span
      title={t("note")}
      className="rounded-full border border-dashed border-stone-400 px-2.5 py-0.5 text-xs font-medium uppercase tracking-wide text-stone-500"
    >
      {t("badge")}
    </span>
  );
}

/**
 * Перенос из открытого источника: это не отзыв нашего пользователя.
 * Пояснение стоит рядом строкой, а не в title — на тач-экране title недоступен.
 */
export function SourceBadge({ name }: { name: string }) {
  const t = useTranslations("web.publicSource");
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-faint">
      <span className="rounded-full border border-dashed border-stone-400 px-2.5 py-0.5 font-medium text-stone-500">
        {t("badge")}
      </span>
      <span className="text-pretty">{t("inline", { name })}</span>
    </span>
  );
}

/** «Есть подтверждение»: к отзыву приложен скриншот или чек (файл приватный). */
export function EvidenceBadge() {
  const t = useTranslations("web.evidence");
  return (
    <span
      title={t("note")}
      className="inline-flex items-center gap-1 rounded-full bg-surface-soft px-2.5 py-0.5 text-xs font-medium text-stone-600"
    >
      <ClipIcon />
      {t("badge")}
    </span>
  );
}

export function StatusBadge({ status }: { status: ComplaintStatus }) {
  const t = useTranslations("web.status");
  const resolved = status === "resolved";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${STYLES[status]} ${
        resolved ? "fl" : ""
      }`}
    >
      {resolved ? <DrawnCheck /> : null}
      {t(status)}
    </span>
  );
}

/** Галочка «решено»: рисуется по контуру один раз при появлении. */
export function DrawnCheck({ className = "size-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden className={className}>
      <path
        className="dr"
        d="M3.5 8.4 6.6 11.5 12.5 5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{ "--len": 16 } as CSSProperties}
      />
    </svg>
  );
}

/** Скрепка: к отзыву приложен файл. Один штрих, та же толщина, что у галочки. */
function ClipIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden className="size-3.5">
      <path
        d="M10.8 5.1 6.3 9.6a1.6 1.6 0 0 0 2.3 2.3l4.5-4.5a3.2 3.2 0 0 0-4.6-4.6L4 7.3a4.8 4.8 0 0 0 6.8 6.8l3.6-3.6"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Благодарность: в ленте стоит рядом с проблемами, но читается как другой тип. */
export function ThanksBadge() {
  const t = useTranslations("web.card");
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
      <svg viewBox="0 0 16 16" fill="none" aria-hidden className="size-3.5">
        <path
          d="M8 13.3S2.6 10.2 2.6 6.4a2.9 2.9 0 0 1 5.4-1.5 2.9 2.9 0 0 1 5.4 1.5c0 3.8-5.4 6.9-5.4 6.9Z"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {t("thanks")}
    </span>
  );
}
