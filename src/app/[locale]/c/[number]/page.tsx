import { Suspense, type ReactNode } from "react";
import { notFound } from "next/navigation";
import { requestNow } from "@/server/public/time";
import type { Locale } from "next-intl";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { ComplaintTimer } from "@/components/site/complaint-timer";
import { Signal, Star } from "@/components/site/icons";
import { BlockSkeleton, SiteShell } from "@/components/site/site-shell";
import { DemoBadge, EvidenceBadge, SourceBadge, StatusBadge } from "@/components/site/status-badge";
import { factsLine } from "@/server/ai/evidence";
import { PromiseLine } from "@/components/site/promise-line";
import { ReplyCheckView } from "@/components/site/reply-check";
import { tashkentToday } from "@/server/ai/heuristics";
import { promiseState } from "@/server/ai/promise";
import { TrustBadge } from "@/components/site/trust-badge";
import { Link } from "@/i18n/navigation";
import { clientEnv } from "@/env";
import { getPublicComplaint } from "@/server/public/complaints";
import { MeTooButton } from "@/components/site/me-too-button";
import { votedIncidents, voterKeysFor } from "@/server/incidents";
import { getCurrentUser } from "@/server/users/auth";

export async function generateMetadata({ params }: PageProps<"/[locale]/c/[number]">) {
  const { locale, number } = await params;
  const t = await getTranslations({ locale: locale as Locale, namespace: "web.complaint" });
  const title = `${t("heading", { number })} — fikrhaq`;
  return { title, openGraph: { siteName: "fikrhaq", title, type: "article" } };
}

export default function ComplaintPage({ params }: PageProps<"/[locale]/c/[number]">) {
  return (
    <Suspense fallback={<BlockSkeleton lines={4} />}>
      <Complaint params={params} />
    </Suspense>
  );
}

function Stars({ value }: { value: number }) {
  return (
    <span aria-hidden className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          filled={i <= value}
          className={`size-4 ${i <= value ? "text-warn" : "text-line-strong"}`}
        />
      ))}
    </span>
  );
}

/**
 * Узел досье: точка на нити слева, заголовок шага и карточка.
 * Нить — у родителя (border-l); точка сидит на ней через ring цвета фона.
 */
function ThreadNode({
  label,
  time,
  dotClass,
  children,
}: {
  label: string;
  time?: ReactNode;
  dotClass: string;
  children: ReactNode;
}) {
  return (
    <li className="relative pl-6">
      <span
        aria-hidden
        className={`absolute -left-[7px] top-1 size-3.5 rounded-full ring-4 ring-background ${dotClass}`}
      />
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <h2 className="text-[15px] font-semibold text-ink-soft">{label}</h2>
        {time ? <span className="text-[13px] text-ink-faint">{time}</span> : null}
      </div>
      {children}
    </li>
  );
}

async function Complaint({ params }: { params: PageProps<"/[locale]/c/[number]">["params"] }) {
  const { locale, number } = await params;
  setRequestLocale(locale as Locale);
  const now = await requestNow();

  const complaint = /^\d+$/.test(number) ? await getPublicComplaint(Number(number)) : null;
  if (!complaint) notFound();

  const t = await getTranslations("web.complaint");
  const tp = await getTranslations("web.promise");
  const tSource = await getTranslations("web.publicSource");
  const tEvidence = await getTranslations("web.evidence");
  const signal = complaint.kind === "signal";
  const botUsername = clientEnv.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME;
  const tm = await getTranslations("web.meToo");
  const viewer = complaint.signal?.active ? await getCurrentUser() : null;
  const votedHere =
    viewer && complaint.signal ? (await votedIncidents(voterKeysFor(viewer), [complaint.signal.id])).size > 0 : false;
  const today = tashkentToday(new Date(now));
  const replies = complaint.messages.map((m) => ({
    ...m,
    promise: promiseState(m.promisedUntil, m.promiseKept, today),
  }));
  const promiseOverdue =
    complaint.status !== "resolved" &&
    replies.some((m) => m.promise === "overdue" || m.promise === "broken");
  const format = await getFormatter();
  const ru = locale === "ru";
  const topic = ru ? complaint.topicRu : complaint.topicUz;
  const category = ru ? complaint.companyCategoryRu : complaint.companyCategoryUz;
  const dateTime = (d: Date) =>
    format.dateTime(d, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

  return (
    <SiteShell>
      <article className="mx-auto flex w-full max-w-2xl flex-col gap-7">
        <header className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2 text-sm text-ink-faint">
            <Link
              href={`/company/${complaint.companySlug}`}
              className="font-semibold text-foreground hover:text-accent"
            >
              {complaint.companyName}
            </Link>
            <span aria-hidden>·</span>
            <span>{category}</span>
            {topic ? (
              <>
                <span aria-hidden>·</span>
                <span>{topic}</span>
              </>
            ) : null}
          </div>
          <h1 className="h-page max-sm:text-[1.625rem]">
            {complaint.title ?? t("heading", { number: complaint.number })}
          </h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            {complaint.isDemo ? <DemoBadge /> : null}
            {complaint.source ? <SourceBadge name={complaint.source.name} /> : null}
            {complaint.hasEvidence ? <EvidenceBadge /> : null}
            {signal ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-soft px-2.5 py-0.5 text-xs font-medium text-ink-soft">
                <Signal className="size-3.5" />
                {t("signal.badge")}
              </span>
            ) : (
              <StatusBadge status={complaint.status} />
            )}
            {promiseOverdue ? (
              <span className="rounded-full bg-warn-soft px-2.5 py-0.5 text-xs font-medium text-warn">
                {tp("overdueBadge")}
              </span>
            ) : null}
            <TrustBadge level={complaint.authorTrust} />
            {signal ? null : (
              <ComplaintTimer
                createdAt={complaint.createdAt.toISOString()}
                firstResponseAt={complaint.firstResponseAt?.toISOString() ?? null}
                now={now}
              />
            )}
          </div>
          <p className="text-sm text-ink-faint">
            {t("published", { date: dateTime(complaint.createdAt) })} · #{complaint.number}
          </p>
        </header>

        {signal ? (
          <>
            <section className="rounded-[10px] border border-line bg-surface p-5">
              <p className="whitespace-pre-line leading-relaxed">{complaint.body}</p>
              <p className="mt-4 text-xs text-ink-faint">{t("piiNote")}</p>
            </section>
            <section className="flex flex-col gap-3 rounded-[10px] border border-line bg-surface p-5">
              <h2 className="text-[17px] font-semibold">{t("signal.title")}</h2>
              <p className="text-sm text-ink-soft">{t("signal.hint")}</p>
              {complaint.signal ? (
                <div className="flex flex-wrap items-center gap-3">
                  {complaint.signal.active ? (
                    <MeTooButton
                      incidentId={complaint.signal.id}
                      count={complaint.signal.meToo}
                      voted={votedHere}
                      botHref={botUsername ? `https://t.me/${botUsername}?start=me2_${complaint.signal.id}` : null}
                      labels={{ idle: tm("idle"), done: tm("done") }}
                    />
                  ) : (
                    <>
                      <span className="text-base font-semibold">
                        {t("signal.meToo", { n: complaint.signal.meToo })}
                      </span>
                      <span className="text-sm text-ink-soft">{t("signal.ended")}</span>
                    </>
                  )}
                </div>
              ) : null}
              <Link href="/#now" className="text-sm font-semibold text-accent hover:underline">
                {t("signal.nowLink")}
              </Link>
            </section>
          </>
        ) : (
          <ol className="relative ml-1.5 flex flex-col gap-7 border-l-2 border-line pl-0">
            <ThreadNode
              label={t("threadComplaint")}
              time={<time dateTime={complaint.createdAt.toISOString()}>{dateTime(complaint.createdAt)}</time>}
              dotClass="bg-line-strong"
            >
              <section className="rounded-[10px] border border-line bg-surface p-5">
                {/* Рассказ автора — цитата: линейка слева, текст вторичным цветом. */}
                <p className="whitespace-pre-line border-l-2 border-line-strong pl-4 leading-relaxed text-ink-soft">
                  {complaint.body}
                </p>
                {complaint.evidenceFacts ? (
                  <p className="mt-3 rounded-[10px] bg-surface-soft px-3.5 py-2.5 text-sm font-semibold">
                    {tEvidence("badge")} · {factsLine(complaint.evidenceFacts)}
                  </p>
                ) : null}
                {complaint.source ? (
                  <p className="mt-3 text-xs text-ink-faint">
                    {complaint.source.name}
                    {complaint.source.url ? (
                      <>
                        {" · "}
                        <a
                          href={complaint.source.url}
                          rel="nofollow noopener noreferrer"
                          target="_blank"
                          className="font-semibold text-accent hover:underline"
                        >
                          {tSource("link")}
                        </a>
                      </>
                    ) : null}
                  </p>
                ) : null}
                {complaint.incidentDate || complaint.ask ? (
                  <dl className="mt-4 flex flex-col gap-1 border-t border-line pt-3 text-sm text-ink-soft">
                    {complaint.incidentDate ? (
                      <div>
                        {t("when", {
                          date: format.dateTime(new Date(`${complaint.incidentDate}T12:00:00+05:00`), {
                            day: "numeric",
                            month: "long",
                            year: "numeric",
                            timeZone: "Asia/Tashkent",
                          }),
                        })}
                      </div>
                    ) : null}
                    {complaint.ask ? <div>{t("ask", { text: complaint.ask })}</div> : null}
                  </dl>
                ) : null}
                <p className="mt-4 text-xs text-ink-faint">{t("piiNote")}</p>
              </section>
            </ThreadNode>

            <ThreadNode
              label={t("repliesTitle")}
              time={
                replies.length ? (
                  <time dateTime={replies[0]!.createdAt.toISOString()}>{dateTime(replies[0]!.createdAt)}</time>
                ) : undefined
              }
              dotClass={replies.length ? "bg-ok" : "bg-line-strong"}
            >
              {replies.length ? (
                <div className="flex flex-col gap-3">
                  {/* Ответ компании: зелёный край — это статус «ответ есть», не украшение. */}
                  {replies.map((m) => (
                    <div
                      key={m.id}
                      className="rounded-[10px] border border-line border-l-[3px] border-l-ok bg-surface p-5"
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-3 text-xs text-ink-faint">
                        <span className="font-semibold text-foreground">
                          {complaint.companyName} · {t("companyRep")}
                        </span>
                        <time dateTime={m.createdAt.toISOString()}>{dateTime(m.createdAt)}</time>
                      </div>
                      <p className="whitespace-pre-line leading-relaxed">{m.body}</p>
                      {m.promise && m.promisedUntil ? (
                        <PromiseLine state={m.promise} promisedUntil={m.promisedUntil} />
                      ) : null}
                      {m.check ? <ReplyCheckView check={m.check} /> : null}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-[10px] border border-line bg-surface p-4 text-sm text-ink-soft">
                  {t("noReplies")}
                </p>
              )}
            </ThreadNode>

            <ThreadNode
              label={t("verdictTitle")}
              dotClass={
                complaint.resolution
                  ? complaint.resolution.resolved
                    ? "bg-ok"
                    : "bg-danger"
                  : "bg-line-strong"
              }
            >
              <section className="flex flex-col gap-2 rounded-[10px] border border-line bg-surface p-5">
                {complaint.resolution ? (
                  <>
                    <p
                      className={
                        complaint.resolution.resolved
                          ? "font-semibold text-ok"
                          : "font-semibold text-danger"
                      }
                    >
                      {complaint.resolution.resolved ? t("verdictResolved") : t("verdictNotResolved")}
                    </p>
                    {complaint.resolution.rating ? (
                      <p className="flex items-center gap-2 text-sm text-ink-soft">
                        <Stars value={complaint.resolution.rating} />
                        {t("rating", { n: complaint.resolution.rating })}
                      </p>
                    ) : null}
                    {complaint.resolution.comment ? (
                      <p className="border-l-2 border-line-strong pl-4 text-sm text-ink-soft">
                        {complaint.resolution.comment}
                      </p>
                    ) : null}
                    {!complaint.resolution.resolved && complaint.clarification ? (
                      <blockquote className="border-l-2 border-line-strong pl-4 text-ink-soft">
                        <p className="whitespace-pre-line">{complaint.clarification.body}</p>
                        <footer className="mt-1 text-xs text-ink-faint">
                          {t("clarificationFrom")} ·{" "}
                          <time dateTime={complaint.clarification.createdAt.toISOString()}>
                            {dateTime(complaint.clarification.createdAt)}
                          </time>
                        </footer>
                      </blockquote>
                    ) : null}
                  </>
                ) : (
                  <p className="text-sm text-ink-soft">{t("verdictPending")}</p>
                )}
              </section>
            </ThreadNode>
          </ol>
        )}
      </article>
    </SiteShell>
  );
}
