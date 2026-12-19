import type { CSSProperties } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { enterClass, stepIndex } from "@/lib/motion";
import type { PublicComplaintCard } from "@/server/public/complaints";
import { ComplaintTimer } from "./complaint-timer";
import { DemoBadge, EvidenceBadge, SourceBadge, StatusBadge, ThanksBadge } from "./status-badge";

/** Карточка жалобы для лент: компания, тема, статус, таймер, отрывок. */
export function ComplaintCard({
  complaint,
  now,
  showCompany = true,
  index = 0,
}: {
  complaint: PublicComplaintCard;
  now: number;
  showCompany?: boolean;
  /** Место в ленте: задаёт задержку каскада. */
  index?: number;
}) {
  const locale = useLocale();
  const t = useTranslations("web.card");
  const topic = locale === "ru" ? complaint.topicRu : complaint.topicUz;

  return (
    <article
      style={{ "--i": stepIndex(index) } as CSSProperties}
      className={`${enterClass(index)} lift relative rounded-3xl bg-surface p-4 hover:bg-surface-soft`}
    >
      {/* Шапка в одну строку на любом экране: компания слева, статус справа. */}
      <div className="mb-2 flex items-center gap-3 text-sm">
        {showCompany ? (
          <Link
            href={`/company/${complaint.companySlug}`}
            className="relative z-10 flex min-w-0 items-center gap-2.5 font-semibold text-stone-900 hover:text-accent"
          >
            <span
              aria-hidden
              className="grid size-9 flex-none place-items-center rounded-full bg-petal text-[13px] font-extrabold text-primary-ink"
            >
              {complaint.companyName.charAt(0)}
            </span>
            <span className="truncate">{complaint.companyName}</span>
          </Link>
        ) : null}
        <span className="ml-auto flex flex-none items-center gap-2">
          {complaint.isDemo ? <DemoBadge /> : null}
          {complaint.hasEvidence ? <EvidenceBadge /> : null}
          {complaint.kind === "thanks" ? <ThanksBadge /> : <StatusBadge status={complaint.status} />}
        </span>
      </div>
      <Link href={`/c/${complaint.number}`} className="block after:absolute after:inset-0">
        <span className="sr-only">{t("open", { number: complaint.number })}</span>
        {complaint.title ? (
          <h2 className="mb-1 text-pretty font-semibold leading-snug text-stone-900">{complaint.title}</h2>
        ) : null}
        <p className="line-clamp-2 max-w-[78ch] text-sm leading-relaxed text-ink-soft">{complaint.body}</p>
      </Link>
      <div className="mt-3 flex items-center gap-x-3 gap-y-1 text-xs text-ink-faint">
        {/* У благодарности таймера ответа нет: отвечать на «спасибо» компания не обязана. */}
        {complaint.kind === "thanks" ? null : (
          <ComplaintTimer
            createdAt={complaint.createdAt.toISOString()}
            firstResponseAt={complaint.firstResponseAt?.toISOString() ?? null}
            now={now}
          />
        )}
        {topic ? <span className="min-w-0 truncate">{topic}</span> : null}
        <span className="ml-auto flex-none tabular-nums">#{complaint.number}</span>
      </div>
      {/* Перенос из открытого источника отделён от отзывов наших пользователей. */}
      {complaint.source ? (
        <p className="relative z-10 mt-3 border-t border-line pt-2.5">
          <SourceBadge name={complaint.source.name} />
        </p>
      ) : null}
    </article>
  );
}
