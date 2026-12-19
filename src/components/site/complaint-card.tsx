import type { CSSProperties } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { enterClass, stepIndex } from "@/lib/motion";
import type { PublicComplaintCard } from "@/server/public/complaints";
import { ComplaintTimer } from "./complaint-timer";
import { DemoBadge, EvidenceBadge, SourceBadge, StatusBadge, ThanksBadge } from "./status-badge";

function excerpt(text: string, max = 180): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max).trimEnd()}…` : flat;
}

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
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        {showCompany ? (
          <Link
            href={`/company/${complaint.companySlug}`}
            className="relative z-10 flex items-center gap-2.5 font-semibold text-stone-900 hover:text-accent"
          >
            <span
              aria-hidden
              className="grid size-9 flex-none place-items-center rounded-full bg-petal text-[13px] font-extrabold text-primary-ink"
            >
              {complaint.companyName.charAt(0)}
            </span>
            {complaint.companyName}
          </Link>
        ) : null}
        {topic ? <span className="text-ink-faint">{topic}</span> : null}
        <span className="ml-auto flex items-center gap-2">
          {complaint.isDemo ? <DemoBadge /> : null}
          {complaint.source ? <SourceBadge name={complaint.source.name} /> : null}
          {complaint.hasEvidence ? <EvidenceBadge /> : null}
          {complaint.kind === "thanks" ? <ThanksBadge /> : <StatusBadge status={complaint.status} />}
        </span>
      </div>
      <Link href={`/c/${complaint.number}`} className="block after:absolute after:inset-0">
        <span className="sr-only">{t("open", { number: complaint.number })}</span>
        {complaint.title ? (
          <h3 className="mb-1 font-semibold leading-snug text-stone-900">{complaint.title}</h3>
        ) : null}
        <p className="line-clamp-2 text-sm leading-relaxed text-ink-soft">{excerpt(complaint.body)}</p>
      </Link>
      <div className="mt-3 flex items-center justify-between text-xs text-ink-faint">
        {/* У благодарности таймера ответа нет: отвечать на «спасибо» компания не обязана. */}
        {complaint.kind === "thanks" ? (
          <span />
        ) : (
          <ComplaintTimer
            createdAt={complaint.createdAt.toISOString()}
            firstResponseAt={complaint.firstResponseAt?.toISOString() ?? null}
            now={now}
          />
        )}
        <span>#{complaint.number}</span>
      </div>
    </article>
  );
}
