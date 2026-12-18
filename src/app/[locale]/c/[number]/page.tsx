import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requestNow } from "@/server/public/time";
import type { Locale } from "next-intl";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { ComplaintTimer } from "@/components/site/complaint-timer";
import { BlockSkeleton, SiteShell } from "@/components/site/site-shell";
import { DemoBadge, StatusBadge } from "@/components/site/status-badge";
import { PromiseLine } from "@/components/site/promise-line";
import { ReplyCheckView } from "@/components/site/reply-check";
import { tashkentToday } from "@/server/ai/heuristics";
import { promiseState } from "@/server/ai/promise";
import { TrustBadge } from "@/components/site/trust-badge";
import { Link } from "@/i18n/navigation";
import { clientEnv } from "@/env";
import { getPublicComplaint } from "@/server/public/complaints";

export default function ComplaintPage({ params }: PageProps<"/[locale]/c/[number]">) {
  return (
    <Suspense fallback={<BlockSkeleton lines={4} />}>
      <Complaint params={params} />
    </Suspense>
  );
}

function Stars({ value }: { value: number }) {
  return (
    <span aria-hidden className="text-lg tracking-wide">
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={i <= value ? "text-amber-400" : "text-stone-300"}>
          ★
        </span>
      ))}
    </span>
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
  const signal = complaint.kind === "signal";
  const botUsername = clientEnv.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME;
  const today = tashkentToday(new Date(now));
  const replies = complaint.messages.map((m) => ({ ...m, promise: promiseState(m.promisedUntil, m.promiseKept, today) }));
  const promiseOverdue = complaint.status !== "resolved" && replies.some((m) => m.promise === "overdue" || m.promise === "broken");
  const format = await getFormatter();
  const ru = locale === "ru";
  const topic = ru ? complaint.topicRu : complaint.topicUz;
  const category = ru ? complaint.companyCategoryRu : complaint.companyCategoryUz;
  const dateTime = (d: Date) =>
    format.dateTime(d, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

  return (
    <SiteShell>
      <article className="mx-auto flex w-full max-w-2xl flex-col gap-6">
        <header className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2 text-sm text-stone-500">
            <Link
              href={`/company/${complaint.companySlug}`}
              className="font-semibold text-stone-900 hover:text-brand"
            >
              {complaint.companyName}
            </Link>
            <span>·</span>
            <span>{category}</span>
            {topic ? (
              <>
                <span>·</span>
                <span>{topic}</span>
              </>
            ) : null}
          </div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            {complaint.title ?? t("heading", { number: complaint.number })}
          </h1>
          <div className="flex flex-wrap items-center gap-3">
            {complaint.isDemo ? <DemoBadge /> : null}
            {signal ? (
              <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-medium text-sky-900">{t("signal.badge")}</span>
            ) : (
              <StatusBadge status={complaint.status} />
            )}
            {promiseOverdue ? (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-900">
                ⌛ {tp("overdueBadge")}
              </span>
            ) : null}
            <TrustBadge level={complaint.authorTrust.level} demo={complaint.authorTrust.demo} />
            {signal ? null : (
              <ComplaintTimer
                createdAt={complaint.createdAt.toISOString()}
                firstResponseAt={complaint.firstResponseAt?.toISOString() ?? null}
                now={now}
              />
            )}
            <span className="text-sm text-stone-500">
              {t("published", { date: dateTime(complaint.createdAt) })} · #{complaint.number}
            </span>
          </div>
        </header>

        <section className="rounded-2xl border border-stone-200 bg-white p-5">
          <p className="whitespace-pre-line leading-relaxed text-stone-800">{complaint.body}</p>
          {complaint.incidentDate || complaint.ask ? (
            <div className="mt-4 flex flex-col gap-1 border-t border-stone-100 pt-3 text-sm text-stone-700">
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
            </div>
          ) : null}
          <p className="mt-4 text-xs text-stone-400">{t("piiNote")}</p>
        </section>

        {signal ? (
          <section className="flex flex-col gap-3 rounded-2xl border border-sky-200 bg-sky-50/60 p-5">
            <h2 className="text-lg font-semibold">{t("signal.title")}</h2>
            <p className="text-sm text-stone-700">{t("signal.hint")}</p>
            {complaint.signal ? (
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-base font-semibold text-sky-900">{t("signal.meToo", { n: complaint.signal.meToo })}</span>
                {complaint.signal.active && botUsername ? (
                  <a
                    href={`https://t.me/${botUsername}?start=me2_${complaint.signal.id}`}
                    className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
                  >
                    {t("signal.meTooButton")}
                  </a>
                ) : null}
                {!complaint.signal.active ? <span className="text-sm text-stone-500">{t("signal.ended")}</span> : null}
              </div>
            ) : null}
            <Link href="/#now" className="text-sm font-medium text-brand hover:underline">
              {t("signal.nowLink")}
            </Link>
          </section>
        ) : (
          <>
        <section className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">{t("repliesTitle")}</h2>
            {replies.length ? (
              replies.map((m) => (
                <div key={m.id} className="rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4">
                  <div className="mb-1 flex items-center justify-between text-xs text-stone-500">
                    <span className="font-medium text-emerald-800">
                      {complaint.companyName} · {t("companyRep")}
                    </span>
                    <time dateTime={m.createdAt.toISOString()}>{dateTime(m.createdAt)}</time>
                  </div>
                  <p className="whitespace-pre-line text-stone-800">{m.body}</p>
                  {m.promise && m.promisedUntil ? <PromiseLine state={m.promise} promisedUntil={m.promisedUntil} /> : null}
                  {m.check ? <ReplyCheckView check={m.check} /> : null}
                </div>
              ))
            ) : (
              <p className="rounded-2xl border border-dashed border-stone-300 p-4 text-sm text-stone-500">
                {t("noReplies")}
              </p>
            )}
          </section>
  
          <section className="flex flex-col gap-2 rounded-2xl border border-stone-200 bg-white p-5">
            <h2 className="text-lg font-semibold">{t("verdictTitle")}</h2>
            {complaint.resolution ? (
              <>
                <p
                  className={
                    complaint.resolution.resolved ? "font-medium text-emerald-700" : "font-medium text-rose-700"
                  }
                >
                  {complaint.resolution.resolved ? t("verdictResolved") : t("verdictNotResolved")}
                </p>
                {complaint.resolution.rating ? (
                  <p className="flex items-center gap-2 text-sm text-stone-600">
                    <Stars value={complaint.resolution.rating} />
                    {t("rating", { n: complaint.resolution.rating })}
                  </p>
                ) : null}
                {complaint.resolution.comment ? (
                  <p className="text-sm text-stone-600">«{complaint.resolution.comment}»</p>
                ) : null}
                {!complaint.resolution.resolved && complaint.clarification ? (
                  <blockquote className="rounded-xl border-l-4 border-rose-300 bg-rose-50/60 px-4 py-3 text-stone-800">
                    <p className="whitespace-pre-line">{complaint.clarification.body}</p>
                    <footer className="mt-1 text-xs text-stone-500">
                      {t("clarificationFrom")} ·{" "}
                      <time dateTime={complaint.clarification.createdAt.toISOString()}>
                        {dateTime(complaint.clarification.createdAt)}
                      </time>
                    </footer>
                  </blockquote>
                ) : null}
              </>
            ) : (
              <p className="text-sm text-stone-500">{t("verdictPending")}</p>
            )}
          </section>
          </>
        )}
      </article>
    </SiteShell>
  );
}
