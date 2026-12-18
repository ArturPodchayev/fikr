import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import { requestNow } from "@/server/public/time";
import type { Locale } from "next-intl";
import { getFormatter, getLocale, getTranslations, setRequestLocale } from "next-intl/server";
import { ComplaintCard } from "@/components/site/complaint-card";
import { CompanySearchForm } from "@/components/site/company-search-form";
import { BlockSkeleton, botStartUrl, SiteShell } from "@/components/site/site-shell";
import { Link } from "@/i18n/navigation";
import { formatDurationWith, HOUR_MS } from "@/lib/duration";
import { listActiveIncidents } from "@/server/incidents";
import { countResolvedToday, listPublicComplaints, topicTrends } from "@/server/public/complaints";
import { getRatings } from "@/server/public/stats";

export default async function Home({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const t = await getTranslations("web.home");
  const bot = botStartUrl();

  return (
    <SiteShell>
      <section className="grid gap-6 md:grid-cols-[1.4fr_1fr] md:items-start">
        <div className="flex flex-col gap-5">
          <h1 className="text-3xl font-bold leading-tight tracking-tight sm:text-5xl">{t("title")}</h1>
          <p className="max-w-xl text-lg text-stone-600">{t("lead")}</p>
          {bot ? (
            <a
              href={bot}
              className="group flex w-full max-w-md flex-col rounded-2xl bg-brand px-6 py-5 text-white shadow-sm transition hover:opacity-95"
            >
              <span className="text-xl font-semibold">{t("cta")} →</span>
              <span className="text-sm text-white/80">{t("ctaHint")}</span>
            </a>
          ) : null}
          <div className="max-w-md">
            <CompanySearchForm />
          </div>
        </div>
        {/* Якорь «Что сломалось сейчас»: на него ссылаются страницы сигналов (/#now). */}
        <div id="now" className="scroll-mt-20" />
        <Panel title={t("incidentsTitle")} accent>
          <Suspense fallback={<BlockSkeleton lines={2} />}>
            <ResolvedToday />
            <Incidents />
          </Suspense>
        </Panel>
      </section>

      <Suspense fallback={<BlockSkeleton lines={4} />}>
        <RatingBlocks />
      </Suspense>

      <section className="grid gap-6 md:grid-cols-[1.6fr_1fr]">
        <div className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between">
            <h2 className="text-xl font-semibold">{t("feedTitle")}</h2>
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
  accent,
  children,
}: {
  title: string;
  hint?: string;
  accent?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      className={`flex flex-col gap-3 rounded-2xl border p-5 ${
        accent ? "border-amber-200 bg-amber-50/50" : "border-stone-200 bg-white"
      }`}
    >
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        {hint ? <p className="text-sm text-stone-500">{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-stone-500">{children}</p>;
}

async function ResolvedToday() {
  await connection();
  const [n, t] = await Promise.all([countResolvedToday(), getTranslations("web.home")]);
  return (
    <p className="flex items-baseline gap-2 border-b border-amber-200/70 pb-3">
      <span className="text-3xl font-bold tabular-nums text-brand">{n}</span>
      <span className="text-sm text-stone-600">{t("resolvedToday", { count: n })}</span>
    </p>
  );
}

async function Incidents() {
  await connection();
  const [incidents, t] = await Promise.all([listActiveIncidents(5), getTranslations("web.home")]);
  if (!incidents.length) return <Empty>{t("incidentsEmpty")}</Empty>;
  return (
    <ul className="flex flex-col gap-2">
      {incidents.map((i) => (
        <li key={i.id} className="flex items-center justify-between gap-3 rounded-xl bg-white p-3">
          <span className="font-medium">{i.companyName}</span>
          <span className="text-right text-sm">
            <span className="font-semibold text-rose-700">
              {t("incidentCount", { count: i.complaintsLastHour })}
            </span>
            {i.meToo ? (
              <span className="block text-xs text-stone-500">{t("incidentMeToo", { n: i.meToo })}</span>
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
        <h2 className="text-xl font-semibold">{t("banksTitle")}</h2>
        <Link href="/banks" className="text-sm font-medium text-brand hover:underline">
          {t("banksAll")} →
        </Link>
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <Panel title={t("bestTitle")} hint={t("bestHint")}>
          {best.length ? (
            <ol className="flex flex-col divide-y divide-stone-100">
              {best.map((c, i) => (
                <li key={c.id} className="flex items-center gap-3 py-2.5">
                  <span className="w-5 text-sm font-semibold text-stone-400">{i + 1}</span>
                  <Link href={`/company/${c.slug}`} className="flex-1 font-medium hover:text-brand">
                    {c.name}
                  </Link>
                  <span className="text-sm text-stone-500">
                    {format.number(c.resolved / c.complaints, { style: "percent" })}
                  </span>
                  <span
                    className="w-14 rounded-lg bg-emerald-50 px-2 py-0.5 text-center text-sm font-semibold tabular-nums text-emerald-700"
                    title={t("score")}
                  >
                    {format.number(c.score, { maximumFractionDigits: 0 })}
                  </span>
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
                <li key={c.id} className="flex items-center gap-3 py-2.5">
                  <Link href={`/company/${c.slug}`} className="flex-1 font-medium hover:text-brand">
                    {c.name}
                  </Link>
                  <span className="text-sm font-semibold text-rose-700">
                    {t("unanswered", { count: c.unanswered })}
                  </span>
                  {c.medianWaitHours !== null ? (
                    <span className="w-24 text-right text-xs text-stone-500">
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
      <p className="rounded-2xl border border-dashed border-stone-300 p-8 text-center text-stone-500">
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
    <ul className="flex flex-col gap-3">
      {trends.map((x) => (
        <li key={x.topicUz} className="flex flex-col gap-1">
          <div className="flex justify-between text-sm">
            <span>{locale === "ru" ? x.topicRu : x.topicUz}</span>
            <span className="font-semibold tabular-nums">{x.count}</span>
          </div>
          <div className="h-1.5 rounded-full bg-stone-100">
            <div className="h-1.5 rounded-full bg-brand" style={{ width: `${(x.count / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
