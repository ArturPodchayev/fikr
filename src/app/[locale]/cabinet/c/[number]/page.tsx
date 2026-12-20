import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { RiskBadges, StatusPill } from "@/components/cabinet/badges";
import { LiveTimer } from "@/components/cabinet/live-timer";
import { ReplyForm } from "@/components/cabinet/reply-form";
import { CabinetShell, CabinetSkeleton } from "@/components/cabinet/shell";
import { Link } from "@/i18n/navigation";
import { requestNow } from "@/server/public/time";
import { getCabinetComplaint, signAttachments } from "@/server/cabinet/complaint";
import { listTemplates } from "@/server/cabinet/settings";
import { PromiseLine } from "@/components/site/promise-line";
import { ReplyCheckView } from "@/components/site/reply-check";
import { tashkentToday } from "@/server/ai/heuristics";
import { promiseState } from "@/server/ai/promise";
import { disputeLabelAction, takeInWorkAction } from "../../actions";
import { requireMember, toLocale } from "../../guard";

type Props = PageProps<"/[locale]/cabinet/c/[number]">;

export default function CabinetComplaintPage(props: Props) {
  return (
    <Suspense fallback={<CabinetSkeleton />}>
      <ComplaintDetail {...props} />
    </Suspense>
  );
}

const card = "flex flex-col gap-3 rounded-[10px] border border-line bg-surface p-4 sm:p-5";

async function ComplaintDetail({ params }: Props) {
  const { locale: raw, number: rawNumber } = await params;
  const locale = toLocale(raw);
  setRequestLocale(locale);
  await connection();
  const member = await requireMember(locale);

  const data = /^\d{1,9}$/.test(rawNumber) ? await getCabinetComplaint(member, Number(rawNumber)) : null;
  if (!data) notFound();
  const templates = await listTemplates(member.companyId);
  const attachments = await signAttachments(data.attachments);

  const t = await getTranslations("cabinet");
  const tc = await getTranslations("cabinet.replyCheck");
  const format = await getFormatter();
  const { complaint, thread, resolution } = data;
  const now = await requestNow();
  const topic = locale === "ru" ? data.topicRu : data.topicUz;
  const dateTime = (d: Date) =>
    format.dateTime(d, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const fromLabel = { user: t("detail.fromUser"), company: t("detail.fromCompany"), system: t("detail.fromSystem") };

  return (
    <CabinetShell member={member} active="queue">
      <Link href="/cabinet/queue" className="text-sm font-medium text-ink-soft hover:text-foreground">
        {t("detail.back")}
      </Link>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-4">
          <article className={card}>
            <div className="flex flex-wrap items-center gap-2 text-sm text-ink-faint">
              <span className="tabular-nums">#{complaint.number}</span>
              <span>·</span>
              <span className="font-medium text-foreground">{topic ?? t("queue.noTopic")}</span>
              <span>·</span>
              <span>{t(`urgency.${complaint.urgency}`)}</span>
              <span>·</span>
              <span>{t("detail.created", { date: dateTime(complaint.createdAt) })}</span>
            </div>
            <h1 className="text-xl font-semibold">
              {complaint.title ?? t("detail.heading", { number: complaint.number })}
            </h1>
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill status={complaint.status} />
              <LiveTimer
                createdAt={complaint.createdAt.toISOString()}
                firstResponseAt={complaint.firstResponseAt?.toISOString() ?? null}
                now={now}
              />
              <RiskBadges complaint={complaint} />
            </div>
            <p className="text-sm text-ink-faint">
              {t("detail.author", { name: data.authorFirstName ?? t("detail.anonymous") })}
            </p>
            <p className="text-[15px] leading-relaxed whitespace-pre-wrap">{complaint.body}</p>
            {complaint.transcript && complaint.transcript !== complaint.body ? (
              <div className="rounded-[10px] bg-surface-soft p-3">
                <h2 className="mb-1 text-xs font-semibold tracking-wide text-ink-faint uppercase">
                  {t("detail.transcript")}
                </h2>
                <p className="text-sm whitespace-pre-wrap">{complaint.transcript}</p>
              </div>
            ) : null}
          </article>

          {data.attachments.length ? (
            <section className={card}>
              <h2 className="text-sm font-semibold">{t("detail.attachments")}</h2>
              {!attachments.configured ? (
                <p className="text-sm text-ink-faint">{t("detail.storageOff")}</p>
              ) : (
                <div className="flex flex-wrap gap-3">
                  {attachments.links.map((a) =>
                    !a.url ? (
                      <p key={a.id} className="text-sm text-red-600">
                        {t("detail.attachmentError")}
                      </p>
                    ) : a.kind === "photo" ? (
                      <a key={a.id} href={a.url} target="_blank" rel="noreferrer" title={t("detail.photo")}>
                        {/* Подписанная ссылка на приватный бакет: next/image тут не нужен */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={a.url} alt={t("detail.photo")} className="h-40 rounded-[10px] border border-line object-cover" />
                      </a>
                    ) : (
                      <div key={a.id} className="flex flex-col gap-1">
                        <span className="text-xs text-ink-faint">{t("detail.voice")}</span>
                        <audio controls preload="none" src={a.url} />
                      </div>
                    ),
                  )}
                </div>
              )}
            </section>
          ) : null}

          <section className={card}>
            <h2 className="text-sm font-semibold">{t("detail.thread")}</h2>
            {thread.length ? (
              <ol className="flex flex-col gap-3">
                {thread.map((m) => (
                  <li
                    key={m.id}
                    className={`flex flex-col gap-1 rounded-[10px] p-3 text-sm ${
                      m.authorType === "company" ? "ml-6 border border-line bg-surface" : "mr-6 bg-surface-soft"
                    }`}
                  >
                    <span className="flex flex-wrap items-center gap-2 text-xs text-ink-faint">
                      <span className="font-semibold text-ink-soft">{fromLabel[m.authorType]}</span>
                      {m.memberEmail ? <span>{m.memberEmail}</span> : null}
                      <span
                        className={`rounded px-1.5 py-0.5 ${m.visibility === "private" ? "bg-warn-soft text-warn" : "bg-surface-soft text-ink-soft"}`}
                      >
                        {m.visibility === "private" ? t("detail.private") : t("detail.public")}
                      </span>
                      {m.fromAiDraft ? <span className="rounded bg-surface-soft px-1.5 py-0.5 text-ink-soft">{t("detail.aiBadge")}</span> : null}
                      <span className="ml-auto">{dateTime(m.createdAt)}</span>
                    </span>
                    <p className="whitespace-pre-wrap">{m.body}</p>
                    {(() => {
                      const state = promiseState(m.promisedUntil, m.promiseKept, tashkentToday());
                      return state && m.promisedUntil ? <PromiseLine state={state} promisedUntil={m.promisedUntil} /> : null;
                    })()}
                    {m.check ? (
                      <>
                        <ReplyCheckView check={m.check} />
                        {!m.check.disputedAt ? (
                          <form action={disputeLabelAction} className="self-end">
                            <input type="hidden" name="number" value={complaint.number} />
                            <input type="hidden" name="messageId" value={m.id} />
                            <button type="submit" className="text-xs text-ink-faint underline hover:text-foreground">
                              {tc("dispute")}
                            </button>
                          </form>
                        ) : (
                          <p className="self-end text-xs text-ink-faint">{tc("disputed")}</p>
                        )}
                      </>
                    ) : null}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-ink-faint">{t("detail.noMessages")}</p>
            )}
          </section>
        </div>

        <aside className="flex flex-col gap-4">
          {complaint.status === "new" ? (
            <form action={takeInWorkAction}>
              <input type="hidden" name="number" value={complaint.number} />
              <button
                type="submit"
                className="h-11 w-full rounded-[10px] bg-primary px-4 text-sm font-semibold text-primary-ink transition-opacity hover:opacity-90"
              >
                {t("detail.take")}
              </button>
            </form>
          ) : null}

          <section className={card}>
            <h2 className="text-sm font-semibold">{t("reply.title")}</h2>
            <ReplyForm number={complaint.number} companyName={member.companyName} templates={templates} />
          </section>

          <section className={card}>
            <h2 className="text-sm font-semibold">{t("detail.verdictTitle")}</h2>
            {resolution ? (
              <div className="flex flex-col gap-1 text-sm">
                <p className={resolution.resolved ? "font-medium text-ok" : "font-medium text-danger"}>
                  {resolution.resolved ? t("detail.verdictResolved") : t("detail.verdictNotResolved")}
                </p>
                {resolution.rating ? <p>{t("detail.rating", { n: resolution.rating })}</p> : null}
                {resolution.comment ? <p className="text-ink-soft whitespace-pre-wrap">{resolution.comment}</p> : null}
              </div>
            ) : (
              <p className="text-sm text-ink-faint">{t("detail.verdictPending")}</p>
            )}
          </section>

          <Link href={`/c/${complaint.number}`} className="text-sm font-medium text-accent hover:underline">
            {t("detail.publicPage")}
          </Link>
        </aside>
      </div>
    </CabinetShell>
  );
}
