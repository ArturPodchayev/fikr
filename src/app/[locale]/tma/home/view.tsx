import type { ReactNode } from "react";
import { getFormatter, getTranslations } from "next-intl/server";
import { AbleLogo } from "@/components/site/able-logo";
import { ComplaintTimer } from "@/components/site/complaint-timer";
import { MeTooButton } from "@/components/site/me-too-button";
import { clientEnv } from "@/env";
import { Check, Star } from "@/components/site/icons";
import { StatusBadge } from "@/components/site/status-badge";
import { TmaBridge } from "@/components/site/tma-bridge";
import { TrustBadge } from "@/components/site/trust-badge";
import { Link } from "@/i18n/navigation";
import type { TrustLevel } from "@/server/identity/trust";
import type { MyComplaint } from "@/server/users/me";
import { ReplayOnboarding } from "./tma-actions";
import { TmaOnboarding } from "./tma-onboarding";
import { TmaLanguage } from "./tma-language";
import { TmaTabs } from "./tma-tabs";

const STROKE = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

function Chevron() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className="size-4 flex-none text-ink-faint" {...STROKE}>
      <path d="m6 3.5 4.5 4.5L6 12.5" />
    </svg>
  );
}

export interface TmaHomeUser {
  firstName: string | null;
  lastName: string | null;
  telegramUsername: string | null;
  trustLevel: TrustLevel;
}

/** Экран Mini App без загрузки данных: его же рисует проверочная страница с примерами. */
export async function TmaHomeView({
  locale,
  user,
  complaints,
  now,
  able,
  incidents = [],
}: {
  locale: "uz" | "ru";
  user: TmaHomeUser | null;
  complaints: MyComplaint[];
  now: number;
  able: boolean;
  /** «Что сломалось сейчас»: открытые всплески, где можно сказать «у меня тоже». */
  incidents?: TmaIncident[];
}) {
  const t = await getTranslations("web.tma");
  const tm = await getTranslations("web.me");
  const tn = await getTranslations("web.nav");
  if (!user) {
    // Сессии нет (cookie не дошла) — назад на /tma не шлём, чтобы не зациклиться.
    return (
      <Shell newLabel={tn("complain")} locale={locale}>
        <p className="mx-auto mt-24 max-w-xs text-pretty text-center text-sm text-ink-soft">{t("notSignedIn")}</p>
      </Shell>
    );
  }

  const format = await getFormatter();
  const date = (d: Date) => format.dateTime(d, { day: "numeric", month: "short" });
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.telegramUsername || tm("anonymous");

  const stats = [
    { label: tm("statComplaints"), value: complaints.length, ok: false },
    { label: tm("statAnswered"), value: complaints.filter((c) => c.firstResponseAt).length, ok: false },
    { label: tm("statResolved"), value: complaints.filter((c) => c.resolution?.resolved).length, ok: true },
  ];

  const tmt = await getTranslations("web.meToo");
  const th = await getTranslations("web.home");
  const botName = clientEnv.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME;
  const now_ = incidents.length ? (
    <section className="flex flex-col gap-1.5">
      <h2 className="flex items-center gap-2 px-4 pt-1 text-[13px] font-medium uppercase tracking-wide text-warn">
        <span aria-hidden className="relative grid size-2 place-items-center">
          <span className="absolute size-2 animate-ping rounded-full bg-warn opacity-60" />
          <span className="size-2 rounded-full bg-warn" />
        </span>
        {tmt("nowTitle")}
      </h2>
      <div className="divide-y divide-line overflow-hidden rounded-[16px] bg-surface">
        {incidents.map((i) => (
          <div key={i.id} className="flex items-center justify-between gap-3 px-4 py-3">
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-[15px] font-semibold">{i.companyName}</span>
              <span className="text-[13px] text-ink-faint">{th("incidentCount", { count: i.complaintsLastHour })}</span>
            </span>
            <MeTooButton
              incidentId={i.id}
              count={i.meToo}
              voted={i.voted}
              botHref={botName ? `https://t.me/${botName}?start=me2_${i.id}` : null}
              labels={{ idle: tmt("idle"), done: tmt("done") }}
              size="sm"
            />
          </div>
        ))}
      </div>
      <p className="px-4 text-pretty text-[13px] text-ink-faint">{tmt("nowHint")}</p>
    </section>
  ) : null;

  const reviews =
    complaints.length === 0 ? (
      <section className="flex flex-col items-center gap-3 rounded-[16px] bg-surface px-6 py-10 text-center">
        <span aria-hidden className="grid size-14 place-items-center rounded-full bg-brand-soft text-accent">
          <svg viewBox="0 0 24 24" className="size-7" {...STROKE}>
            <path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8.5A1.5 1.5 0 0 1 19 17H10l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 5 5.5Z" />
            <path d="M8.5 11.3h7" />
          </svg>
        </span>
        <h2 className="text-lg font-bold tracking-[-0.02em]">{t("emptyTitle")}</h2>
        <p className="max-w-[30ch] text-pretty text-sm leading-relaxed text-ink-soft">{t("emptyText")}</p>
        <Link
          href="/new"
          className="tma-fallback pr mt-1 inline-flex h-11 items-center rounded-[12px] bg-primary px-5 text-sm font-semibold text-primary-ink"
        >
          {t("emptyCta")}
        </Link>
      </section>
    ) : (
      <>
        <dl className="grid grid-cols-3 divide-x divide-line rounded-[16px] bg-surface py-3.5">
          {stats.map((s) => (
            <div key={s.label} className="flex flex-col-reverse items-center gap-0.5 px-2 text-center">
              <dt className="text-xs text-ink-faint">{s.label}</dt>
              <dd className={`text-[22px] font-semibold leading-none tabular-nums tracking-[-0.03em] ${s.ok ? "text-ok" : ""}`}>
                {s.value}
              </dd>
            </div>
          ))}
        </dl>
        {complaints.map((c) => (
          <ReviewCard key={c.id} c={c} now={now} date={date(c.createdAt)} t={{
            lastReply: t("lastReply", { company: c.companyName }),
            private: tm("private"),
            resolved: tm("resolved"),
            notResolved: tm("notResolved"),
            answerInBot: tm("answerInBot"),
          }} />
        ))}
      </>
    );

  const reviewsWithNow = (
    <>
      {now_}
      {reviews}
    </>
  );

  const profile = (
    <>
      <section className="flex items-center gap-3.5 rounded-[16px] bg-surface p-4">
        <span
          aria-hidden
          className="grid size-14 flex-none place-items-center rounded-full bg-avatar text-xl font-semibold"
        >
          {name.charAt(0).toUpperCase()}
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="truncate text-lg font-bold tracking-[-0.02em]">{name}</h1>
          <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-ink-faint">
            {user.telegramUsername ? <span className="truncate">@{user.telegramUsername}</span> : null}
            <TrustBadge level={user.trustLevel} />
          </div>
        </div>
      </section>

      {able ? (
        user.trustLevel === "able" ? (
          <section className="flex min-h-14 items-center gap-3 rounded-[16px] bg-surface px-4">
            <span aria-hidden className="grid size-8 place-items-center rounded-full bg-ok-soft text-ok">
              <Check className="size-4" />
            </span>
            <span className="flex-1 text-[15px] font-semibold">{t("verified")}</span>
            <span className="rounded-md bg-[#16141a] px-1.5 py-1">
              <AbleLogo className="h-[13px]" />
            </span>
          </section>
        ) : (
          <Link href="/me/able" className="pr flex min-h-16 items-center gap-3 rounded-[16px] bg-surface px-4 py-3">
            <span aria-hidden className="grid size-8 flex-none place-items-center rounded-full bg-brand-soft text-accent">
              <svg viewBox="0 0 24 24" className="size-[18px]" {...STROKE}>
                <path d="M12 3.5 5 6v5.5c0 4.2 2.9 7.6 7 9 4.1-1.4 7-4.8 7-9V6l-7-2.5Z" />
                <path d="m9 12 2.2 2.2L15.5 10" />
              </svg>
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-[15px] font-semibold">{t("verify")}</span>
              <span className="text-pretty text-[13px] text-ink-faint">{t("verifyLead")}</span>
            </span>
            <span className="flex-none rounded-md bg-[#16141a] px-1.5 py-1">
              <AbleLogo className="h-[13px]" />
            </span>
            <Chevron />
          </Link>
        )
      ) : null}

      <section className="flex flex-col gap-1.5">
        <h2 className="px-4 pt-2 text-[13px] font-medium uppercase tracking-wide text-ink-faint">{t("settings")}</h2>
        <div className="divide-y divide-line overflow-hidden rounded-[16px] bg-surface">
          <div className="flex min-h-12 items-center justify-between gap-3 px-4 py-2">
            <span className="text-[15px]">{t("language")}</span>
            <TmaLanguage locale={locale} />
          </div>
          <ReplayOnboarding>
            <span className="flex-1 text-[15px]">{t("howItWorks")}</span>
            <Chevron />
          </ReplayOnboarding>
        </div>
      </section>
    </>
  );

  const ob = await getTranslations("web.tma.onboarding");
  return (
    <Shell newLabel={tn("complain")} locale={locale}>
      <TmaOnboarding
        labels={{
          skip: ob("skip"),
          next: ob("next"),
          start: ob("start"),
          progress: ob.raw("progress") as string,
          slides: [
            { title: ob("s1Title"), text: ob("s1Text") },
            { title: ob("s2Title"), text: ob("s2Text") },
            { title: ob("s3Title"), text: ob("s3Text") },
          ],
          demo: {
            bank: ob("demoBank"),
            text: ob("demoText"),
            reply: ob("demoReply"),
            ai: ob("demoAi"),
            timer: ob("demoTimer"),
            resolved: ob("demoResolved"),
            thanks: ob("demoThanks"),
          },
        }}
      />
      <TmaTabs labels={{ reviews: t("tabReviews"), profile: t("tabProfile") }} reviews={reviewsWithNow} profile={profile} />
    </Shell>
  );
}

export interface TmaIncident {
  id: string;
  companyName: string;
  complaintsLastHour: number;
  meToo: number;
  voted: boolean;
}

function Shell({ children, newLabel, locale }: { children: ReactNode; newLabel: string; locale: "uz" | "ru" }) {
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <TmaBridge newHref={locale === "ru" ? "/ru/new" : "/new"} mainLabel={newLabel} homeLabel={newLabel} chatLabel={newLabel} />
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-3 px-4 pb-8">{children}</main>
    </div>
  );
}

function ReviewCard({
  c,
  now,
  date,
  t,
}: {
  c: MyComplaint;
  now: number;
  date: string;
  t: { lastReply: string; private: string; resolved: string; notResolved: string; answerInBot: string };
}) {
  const reply = [...c.messages].reverse().find((m) => m.authorType === "company");
  return (
    <Link href={`/c/${c.number}`} className="pr flex flex-col gap-2.5 rounded-[16px] bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-[15px] font-semibold">{c.companyName}</span>
          <span className="text-xs text-ink-faint">
            #{c.number} · {date}
          </span>
        </div>
        <StatusBadge status={c.status} />
      </div>
      <p className="line-clamp-2 whitespace-pre-line text-[15px] leading-snug text-ink-soft">{c.title ?? c.body}</p>
      {reply ? (
        <div className="rounded-[12px] bg-surface-soft px-3 py-2.5">
          <p className="text-xs font-semibold text-ink-faint">
            {t.lastReply}
            {reply.visibility === "private" ? ` · ${t.private}` : ""}
          </p>
          <p className="mt-0.5 line-clamp-2 whitespace-pre-line text-sm">{reply.body}</p>
        </div>
      ) : null}
      <div className="flex items-center justify-between gap-2">
        {c.resolution ? (
          <span
            className={`flex items-center gap-1.5 text-[13px] font-semibold ${c.resolution.resolved ? "text-ok" : "text-danger"}`}
          >
            {c.resolution.resolved ? t.resolved : t.notResolved}
            {c.resolution.rating ? (
              <span className="flex gap-0.5" aria-hidden>
                {Array.from({ length: c.resolution.rating }, (_, i) => (
                  <Star key={i} filled className="size-3" />
                ))}
              </span>
            ) : null}
          </span>
        ) : (
          <ComplaintTimer
            createdAt={c.createdAt.toISOString()}
            firstResponseAt={c.firstResponseAt?.toISOString() ?? null}
            now={now}
          />
        )}
        <Chevron />
      </div>
      {!c.resolution && c.firstResponseAt ? <p className="text-[13px] text-ink-faint">{t.answerInBot}</p> : null}
    </Link>
  );
}
