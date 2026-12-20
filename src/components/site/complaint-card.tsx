import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { ComplaintStatus, PublicComplaintCard } from "@/server/public/complaints";
import { ComplaintTimer } from "./complaint-timer";
import { LiveRow } from "./live";
import { DemoBadge, SourceBadge } from "./status-badge";

/*
 * Статус в строке ленты — цветом текста, без плашки. «Новый» не показываем:
 * про него уже сказал таймер «без ответа».
 */
const STATUS_TONE: Partial<Record<ComplaintStatus, string>> = {
  in_progress: "text-warn",
  answered: "text-ok",
  resolved: "text-ok",
  not_resolved: "text-danger",
  escalated: "text-danger",
};

/**
 * Строка ленты: компания и таймер, заголовок, отрывок цитатой, мета.
 * Строки разделяет линейка, а не рамка: лента читается как колонка новостей.
 */
export function ComplaintCard({
  complaint,
  now,
  showCompany = true,
}: {
  complaint: PublicComplaintCard;
  now: number;
  showCompany?: boolean;
  /** Место в ленте. Оставлено для вызывающих: каскада появления у строк нет. */
  index?: number;
}) {
  const locale = useLocale();
  const t = useTranslations("web.card");
  const ts = useTranslations("web.status");
  const te = useTranslations("web.evidence");
  const topic = locale === "ru" ? complaint.topicRu : complaint.topicUz;
  const thanks = complaint.kind === "thanks";
  const tone = STATUS_TONE[complaint.status];
  // Короткий отзыв заголовок пересказывает почти дословно — второй раз его не печатаем.
  const excerpt =
    complaint.title && complaint.body.length <= complaint.title.length * 1.25 ? null : complaint.body;

  const stage = complaint.status === "resolved" ? 2 : complaint.firstResponseAt ? 1 : 0;

  return (
    <LiveRow stage={stage} className="group relative border-t border-line py-4 first:border-t-0 first:pt-1">
      <div className="flex items-center gap-2.5">
        {showCompany ? (
          <>
            <span
              aria-hidden
              className="grid size-7 flex-none place-items-center rounded-full bg-avatar text-[13px] font-bold text-foreground"
            >
              {complaint.companyName.charAt(0)}
            </span>
            <Link
              href={`/company/${complaint.companySlug}`}
              className="relative z-10 -my-2 min-w-0 truncate py-2 text-[15px] font-semibold hover:text-accent"
            >
              {complaint.companyName}
            </Link>
          </>
        ) : null}
        <span className={showCompany ? "ml-auto flex-none" : "flex-none"}>
          {/* У благодарности таймера ответа нет: отвечать на «спасибо» компания не обязана. */}
          {thanks ? (
            <span className="inline-flex items-center rounded-full bg-ok-soft px-2.5 py-1 text-[13px] font-semibold text-ok">
              {t("thanks")}
            </span>
          ) : (
            <ComplaintTimer
              createdAt={complaint.createdAt.toISOString()}
              firstResponseAt={complaint.firstResponseAt?.toISOString() ?? null}
              now={now}
              compactOnPhone
            />
          )}
        </span>
      </div>
      <Link href={`/c/${complaint.number}`} className="mt-1.5 block after:absolute after:inset-0">
        <span className="sr-only">{t("open", { number: complaint.number })}</span>
        {complaint.title ? (
          <h3 className="text-pretty text-[17px] font-semibold leading-snug tracking-[-0.01em] decoration-ink-faint decoration-1 underline-offset-4 group-hover:underline">
            {complaint.title}
          </h3>
        ) : null}
        {excerpt ? (
          <p
            className={`line-clamp-2 max-w-[70ch] text-[15px] leading-relaxed ${
              complaint.title ? "mt-1.5 border-l-2 border-line-strong pl-3 text-ink-soft" : "text-foreground"
            }`}
          >
            {excerpt}
          </p>
        ) : null}
      </Link>
      <p className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-faint">
        {tone && !thanks ? <span className={`font-semibold ${tone}`}>{ts(complaint.status)}</span> : null}
        {topic ? <span className="min-w-0 truncate">{topic}</span> : null}
        {complaint.hasEvidence ? (
          <span title={te("note")} className="relative z-10 inline-flex items-center gap-1">
            <svg viewBox="0 0 16 16" fill="none" aria-hidden className="size-3.5">
              <path
                d="M10.8 5.1 6.3 9.6a1.6 1.6 0 0 0 2.3 2.3l4.5-4.5a3.2 3.2 0 0 0-4.6-4.6L4 7.3a4.8 4.8 0 0 0 6.8 6.8l3.6-3.6"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            {te("badge")}
          </span>
        ) : null}
        {complaint.isDemo ? <DemoBadge /> : null}
        <span className="ml-auto flex-none">#{complaint.number}</span>
      </p>
      {/* Перенос из открытого источника отделён от отзывов наших пользователей. */}
      {complaint.source ? (
        <p className="relative z-10 mt-2.5">
          <SourceBadge name={complaint.source.name} />
        </p>
      ) : null}
    </LiveRow>
  );
}
