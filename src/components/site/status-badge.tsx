import type { CSSProperties } from "react";
import { useTranslations } from "next-intl";
import type { ComplaintStatus } from "@/server/public/complaints";

/** Семантика DESIGN.md: серый — процесс, янтарь — ждём, изумруд — есть ответ/решено, красный — плохо. */
const STYLES: Record<ComplaintStatus, string> = {
  new: "bg-stone-100 text-stone-700",
  in_progress: "bg-warn-soft text-warn",
  answered: "bg-brand-soft text-brand-strong",
  resolved: "bg-emerald-600 text-white",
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

/** Плашка переноса из открытого источника: это не отзыв нашего пользователя. */
export function SourceBadge({ name }: { name: string }) {
  const t = useTranslations("web.publicSource");
  return (
    <span
      title={t("note", { name })}
      className="rounded-full border border-dashed border-stone-400 px-2.5 py-0.5 text-xs font-medium text-stone-500"
    >
      {t("badge")}
    </span>
  );
}

/** «Есть подтверждение»: к отзыву приложен скриншот или чек (файл приватный). */
export function EvidenceBadge() {
  const t = useTranslations("web.evidence");
  return (
    <span
      title={t("note")}
      className="rounded-full bg-surface-soft px-2.5 py-0.5 text-xs font-medium text-stone-600"
    >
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

/** Благодарность: в ленте стоит рядом с проблемами, но читается как другой тип. */
export function ThanksBadge() {
  const t = useTranslations("web.card");
  return (
    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
      🙏 {t("thanks")}
    </span>
  );
}
