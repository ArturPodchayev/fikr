import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import type { Locale } from "next-intl";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Check, Star } from "@/components/site/icons";
import { BlockSkeleton, botStartUrl, SiteShell } from "@/components/site/site-shell";
import { clientEnv } from "@/env";
import { Link } from "@/i18n/navigation";
import { formatDurationWith } from "@/lib/duration";
import { getPublicComplaint } from "@/server/public/complaints";

/** Жалоба, на которой показываем полный цикл (реальная, не демо-данные). */
const SHOWCASE_NUMBER = 21;

export async function generateMetadata({ params }: PageProps<"/[locale]/demo">) {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as Locale, namespace: "web.demo" });
  return { title: `${t("title")} — fikrhaq`, robots: { index: false } };
}

export default async function DemoPage({ params }: PageProps<"/[locale]/demo">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  return (
    <SiteShell>
      <Suspense fallback={<BlockSkeleton lines={5} />}>
        <Demo params={params} />
      </Suspense>
    </SiteShell>
  );
}

function Step({
  n,
  caption,
  children,
}: {
  n: number;
  caption: string;
  children?: React.ReactNode;
}) {
  return (
    <li className="relative pl-10">
      <span
        aria-hidden
        className="absolute left-0 top-0 flex size-7 items-center justify-center rounded-full bg-surface-soft text-sm font-semibold text-foreground"
      >
        {n}
      </span>
      <p className="pt-0.5 font-semibold">{caption}</p>
      {children}
    </li>
  );
}

async function Demo({ params }: { params: PageProps<"/[locale]/demo">["params"] }) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  await connection();

  const complaint = await getPublicComplaint(SHOWCASE_NUMBER);
  if (!complaint || complaint.kind !== "case") notFound();

  const t = await getTranslations("web.demo");
  const tc = await getTranslations("web.replyCheck");
  const tu = await getTranslations("web.units");
  const format = await getFormatter();
  const ru = locale === "ru";
  const bot = botStartUrl();
  const botName = clientEnv.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME;

  const reply = complaint.messages[0] ?? null;
  const answeredIn =
    complaint.firstResponseAt && complaint.createdAt
      ? formatDurationWith(tu, complaint.firstResponseAt.getTime() - complaint.createdAt.getTime())
      : null;
  const resolved = complaint.resolution?.resolved === true;
  const dateTime = (d: Date) =>
    format.dateTime(d, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

  const card = "mt-2 rounded-[10px] border border-line bg-surface p-4 text-sm";
  let n = 0;

  return (
    <section className="mx-auto flex w-full max-w-2xl flex-col gap-7">
      <header className="flex flex-col gap-2">
        <h1 className="h-page">{t("title")}</h1>
        <p className="lead-page">{t("lead", { number: complaint.number })}</p>
      </header>

      <ol className="flex flex-col gap-7">
        <Step n={++n} caption={t("s1")}>
          <div className={card}>
            <p className="font-medium">{complaint.title}</p>
            <p className="mt-1 line-clamp-3 text-ink-soft">{complaint.body}</p>
            <p className="mt-2 text-xs tabular-nums text-ink-faint">{dateTime(complaint.createdAt)}</p>
          </div>
        </Step>

        <Step n={++n} caption={t("s2")}>
          <div className="mt-2 flex flex-wrap gap-2 text-sm">
            <span className="rounded-full bg-surface-soft px-3 py-1 font-medium text-ink-soft">
              {complaint.companyName}
            </span>
            {(ru ? complaint.topicRu : complaint.topicUz) ? (
              <span className="rounded-full bg-surface-soft px-3 py-1 font-medium">
                {ru ? complaint.topicRu : complaint.topicUz}
              </span>
            ) : null}
            <span className="rounded-full bg-surface-soft px-3 py-1 font-medium">
              {ru ? complaint.companyCategoryRu : complaint.companyCategoryUz}
            </span>
          </div>
        </Step>

        {reply && answeredIn ? (
          <Step n={++n} caption={t("s3", { time: answeredIn })}>
            <div className={card}>
              <p className="line-clamp-3 border-l-2 border-line-strong pl-3 text-ink-soft">{reply.body}</p>
              <p className="mt-2 text-xs tabular-nums text-ink-faint">{dateTime(reply.createdAt)}</p>
            </div>
          </Step>
        ) : null}

        {reply?.check ? (
          <Step n={++n} caption={t("s4")}>
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-ok-soft px-3 py-1 text-sm font-medium text-ok">
              <Check className="size-4" />
              {tc(reply.check.verdict)}
            </p>
          </Step>
        ) : null}

        {resolved ? (
          <Step n={++n} caption={t("s5")}>
            {complaint.resolution?.rating ? (
              <p className="mt-2 flex items-center gap-2 text-sm text-ink-soft">
                <span className="flex gap-0.5" aria-hidden>
                  {Array.from({ length: 5 }, (_, i) => (
                    <Star
                      key={i}
                      filled={i < (complaint.resolution?.rating ?? 0)}
                      className="size-4 text-ink-soft"
                    />
                  ))}
                </span>
                {t("ratingLine", { rating: complaint.resolution.rating })}
              </p>
            ) : null}
          </Step>
        ) : null}
      </ol>

      <footer className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
        <Link
          href={`/c/${complaint.number}`}
          className="pr inline-flex h-11 items-center rounded-[10px] bg-primary px-5 text-sm font-semibold text-primary-ink"
        >
          {t("open")}
        </Link>
        {bot && botName ? (
          <a href={bot} className="text-sm font-semibold text-accent hover:underline">
            {t("bot")}
          </a>
        ) : null}
      </footer>
    </section>
  );
}
