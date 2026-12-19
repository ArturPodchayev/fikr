import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import { requestNow } from "@/server/public/time";
import type { Locale } from "next-intl";
import { getFormatter, getLocale, getTranslations, setRequestLocale } from "next-intl/server";
import { ComplaintCard } from "@/components/site/complaint-card";
import { CompanySearchForm } from "@/components/site/company-search-form";
import { ArrowRight } from "@/components/site/icons";
import { BlockSkeleton, botStartUrl, SiteShell } from "@/components/site/site-shell";
import { Link } from "@/i18n/navigation";
import { formatDurationWith, HOUR_MS } from "@/lib/duration";
import { listActiveIncidents } from "@/server/incidents";
import { countResolvedToday, listPublicComplaints, topicTrends } from "@/server/public/complaints";
import { getRatings } from "@/server/public/stats";
import { hasEnoughCases } from "@/server/ratings/score";

export default async function Home({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const t = await getTranslations("web.home");
  const bot = botStartUrl();

  return (
    <SiteShell>
      <section className="grid gap-8 pt-2 md:grid-cols-[1.45fr_1fr] md:items-start md:gap-10">
        <div className="flex flex-col gap-5">
          <h1 className="max-w-xl text-balance text-4xl font-bold leading-[1.08] tracking-[-0.025em] sm:text-[2.75rem]">
            {t("title")}
          </h1>
          <p className="max-w-xl text-pretty text-lg leading-relaxed text-ink-soft">{t("lead")}</p>
          {bot ? (
            <div className="flex flex-col gap-2">
              <a
                href={bot}
                className="inline-flex w-fit items-center gap-2 rounded-xl bg-brand px-5 py-3 font-semibold text-white shadow-card transition-colors hover:bg-brand-strong"
              >
                {t("cta")}
                <ArrowRight className="size-4" />
              </a>
              <span className="text-sm text-ink-faint">{t("ctaHint")}</span>
            </div>
          ) : null}
          <div className="max-w-md pt-1">
            <CompanySearchForm />
          </div>
        </div>

        {/* Якорь «Что сломалось сейчас»: на него ссылаются страницы сигналов (/#now). */}
        <section
          id="now"
          className="flex scroll-mt-24 flex-col gap-3 rounded-2xl border border-line bg-surface p-5 shadow-card"
        >
          <h2 className="text-lg font-semibold">{t("incidentsTitle")}</h2>
          <Suspense fallback={<BlockSkeleton lines={2} />}>
            <Incidents />
            <ResolvedToday />
          </Suspense>
        </section>
      </section>

      <Suspense fallback={<BlockSkeleton lines={4} />}>
        <RatingBlocks />
      </Suspense>

      <section className="grid gap-6 md:grid-cols-[1.6fr_1fr]">
        <div className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between">
            <h2 className="text-xl font-semibold tracking-tight">{t("feedTitle")}</h2>
            <Link href="/feed" className="text-sm font-medium text-brand hover:underline">
              {t("feedAll")} →
            </Link>
          </div>
          <Suspense fallback={<BlockSkeleton lines={4} />}>
            <LiveFeed />
          </Suspense>
        </div>
        <Panel title={t("trendsTitle")}>
          <Suspense fallback={<BlockSkeleton lines={3} />}>
            <Trends />
          </Suspense>
        </Panel>
      </section>
    </SiteShell>
  );
}

function Panel({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <section className="flex h-fit flex-col gap-3 rounded-2xl border border-line bg-surface p-5 shadow-card">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        {hint ? <p className="mt-0.5 text-sm text-ink-faint">{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-ink-soft">{children}</p>;
}

async function ResolvedToday() {
  await connection();
  const [n, t] = await Promise.all([countResolvedToday(), getTranslations("web.home")]);
  return (
    <p className="flex items-baseline gap-2 border-t border-line pt-3">
      <span className="text-2xl font-bold tabular-nums text-brand">{n}</span>
      <span className="text-sm text-ink-soft">{t("resolvedToday", { count: n })}</span>
    </p>
  );
}

async function Incidents() {
  await connection();
  const [incidents, t] = await Promise.all([listActiveIncidents(5), getTranslations("web.home")]);
  if (!incidents.length) {
    return (
      <p className="flex items-center gap-2.5 py-1 text-sm text-ink-soft">
        <span aria-hidden className="size-2 shrink-0 rounded-full bg-emerald-500" />
        {t("incidentsEmpty")}
      </p>
    );
  }
  return (
    <ul className="flex flex-col gap-2">
      {incidents.map((i) => (
        <li key={i.id} className="flex items-center justify-between gap-3 rounded-xl bg-danger-soft px-3.5 py-2.5">
          <span className="font-medium">{i.companyName}</span>
          <span className="text-right text-sm">
            <span className="font-semibold text-danger">
              {t("incidentCount", { count: i.complaintsLastHour })}
            </span>
            {i.meToo ? (
              <span className="block text-xs text-ink-soft">{t("incidentMeToo", { n: i.meToo })}</span>
            ) : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

async function RatingBlocks() {
  await connection();
  const [{ best, silent }, t, tu, format] = await Promise.all([
    getRatings(5, { category: "bank" }),
    getTranslations("web.home"),
    getTranslations("web.units"),
    getFormatter(),
  ]);

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between">
        <h2 className="text-xl font-semibold tracking-tight">{t("banksTitle")}</h2>
        <Link href="/banks" className="text-sm font-medium text-brand hover:underline">
          {t("banksAll")} →
        </Link>
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <Panel title={t("bestTitle")} hint={t("bestHint")}>
          {best.length ? (
            <ol className="flex flex-col divide-y divide-stone-100">
              {best.map((c, i) => (
                <li key={c.id} className="flex flex-col gap-1.5 py-3">
                  <div className="flex items-center gap-3">
                    <span className="w-4 text-sm font-semibold tabular-nums text-ink-faint">{i + 1}</span>
                    <Link href={`/company/${c.slug}`} className="flex-1 font-medium hover:text-brand">
                      {c.name}
                    </Link>
                    {hasEnoughCases(c.complaints) ? (
                      <span className="whitespace-nowrap text-sm tabular-nums text-ink-soft">
                        {t("resolvedShare", {
                          pct: format.number(c.resolved / c.complaints, { style: "percent" }),
                        })}
                      </span>
                    ) : (
                      <span className="whitespace-nowrap text-sm text-ink-faint">{t("lowData")}</span>
                    )}
                    <span
                      className="w-12 rounded-lg bg-surface-soft px-2 py-0.5 text-center text-sm font-semibold tabular-nums text-stone-700"
                      title={t("score")}
                    >
                      {format.number(c.score, { maximumFractionDigits: 0 })}
                    </span>
                  </div>
                  <div className="ml-7 h-[3px] rounded-full bg-stone-100" aria-hidden>
                    {hasEnoughCases(c.complaints) ? (
                      <div
                        className="h-[3px] rounded-full bg-brand"
                        style={{ width: `${Math.round((c.resolved / c.complaints) * 100)}%` }}
                      />
                    ) : null}
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <Empty>{t("bestEmpty")}</Empty>
          )}
        </Panel>
        <Panel title={t("silentTitle")} hint={t("silentHint")}>
          {silent.length ? (
            <ol className="flex flex-col divide-y divide-stone-100">
              {silent.map((c) => (
                <li key={c.id} className="flex items-center gap-3 py-3">
                  <Link href={`/company/${c.slug}`} className="flex-1 font-medium hover:text-brand">
                    {c.name}
                  </Link>
                  <span className="whitespace-nowrap text-sm font-semibold text-danger">
                    {t("unanswered", { count: c.unanswered })}
                  </span>
                  {c.medianWaitHours !== null ? (
                    <span className="w-24 whitespace-nowrap text-right text-xs tabular-nums text-ink-faint">
                      {formatDurationWith(tu, c.medianWaitHours * HOUR_MS)}
                    </span>
                  ) : null}
                </li>
              ))}
            </ol>
          ) : (
            <Empty>{t("silentEmpty")}</Empty>
          )}
        </Panel>
      </div>
    </section>
  );
}

async function LiveFeed() {
  const now = await requestNow();
  const [{ items }, t] = await Promise.all([
    listPublicComplaints({ perPage: 10 }),
    getTranslations("web.feed"),
  ]);
  if (!items.length) {
    return (
      <p className="rounded-2xl border border-dashed border-stone-300 p-8 text-center text-ink-soft">
        {t("empty")}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      {items.map((c) => (
        <ComplaintCard key={c.number} complaint={c} now={now} />
      ))}
    </div>
  );
}

async function Trends() {
  await connection();
  const [trends, t, locale] = await Promise.all([
    topicTrends(7, 6),
    getTranslations("web.home"),
    getLocale(),
  ]);
  if (!trends.length) return <Empty>{t("trendsEmpty")}</Empty>;
  const max = Math.max(...trends.map((x) => x.count));
  return (
    <ul className="flex flex-col gap-3.5">
      {trends.map((x) => (
        <li key={x.topicUz} className="flex flex-col gap-1.5">
          <div className="flex justify-between gap-3 text-sm">
            <span className="text-ink-soft">{locale === "ru" ? x.topicRu : x.topicUz}</span>
            <span className="font-semibold tabular-nums">{x.count}</span>
          </div>
          <div className="h-[3px] rounded-full bg-stone-100">
            <div
              className="h-[3px] rounded-full bg-brand"
              style={{ width: `${(x.count / max) * 100}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
