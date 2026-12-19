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
import { getPlatformStats } from "@/server/public/platform";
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
        <div className="in flex min-w-0 flex-col gap-5">
          <h1 className="h-page max-w-xl sm:text-[2.75rem]">{t("title")}</h1>
          <p className="max-w-xl text-pretty text-lg leading-relaxed text-ink-soft">{t("lead")}</p>

          {/* Две двери: клиенту — оставить отзыв, компании — кабинет. */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-stretch">
            <Link
              href="/new"
              className="pr lift flex min-w-0 flex-1 flex-col justify-center gap-0.5 rounded-2xl bg-primary px-5 py-4 text-primary-ink shadow-[0_8px_24px_rgba(138,28,124,0.45)]"
            >
              <span className="flex items-center gap-2 text-base font-extrabold">
                {t("cta")}
                <ArrowRight className="size-4" />
              </span>
              <span className="text-[13px] font-medium text-primary-ink/65">{t("ctaHint")}</span>
            </Link>
            <Link
              href="/business"
              className="pr lift flex min-w-0 flex-1 flex-col justify-center gap-0.5 rounded-2xl border border-line bg-surface px-5 py-4 hover:bg-surface-soft"
            >
              <span className="flex items-center gap-2 text-base font-extrabold">
                {t("forBusiness")}
                <ArrowRight className="size-4" />
              </span>
              <span className="text-[13px] text-ink-faint">{t("forBusinessHint")}</span>
            </Link>
          </div>
          {bot ? (
            <a href={bot} className="-mt-2 w-fit text-sm font-semibold text-accent hover:underline">
              {t("ctaBot")}
            </a>
          ) : null}

          <div className="max-w-md pt-1">
            <CompanySearchForm />
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <Suspense fallback={<BlockSkeleton lines={1} />}>
            <LiveNumbers />
          </Suspense>
          {/* Якорь «Что сломалось сейчас»: на него ссылаются страницы сигналов (/#now). */}
          <section id="now" className="in in-d2 flex scroll-mt-24 flex-col gap-3">
            <h2 className="px-1 text-lg font-bold tracking-[-0.02em]">{t("incidentsTitle")}</h2>
            <Suspense fallback={<BlockSkeleton lines={2} />}>
              <Incidents />
            </Suspense>
          </section>
        </div>
      </section>

      <Suspense fallback={<BlockSkeleton lines={4} />}>
        <RatingBlocks />
      </Suspense>

      <section className="grid gap-6 md:grid-cols-[1.6fr_1fr]">
        <div className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between">
            <h2 className="text-[22px] font-extrabold tracking-[-0.03em]">{t("feedTitle")}</h2>
            <Link href="/feed" className="text-sm font-bold text-accent hover:underline">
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
    <section className="flex h-fit flex-col gap-3 rounded-3xl border border-line bg-surface p-5">
      <div>
        <h2 className="text-lg font-bold tracking-[-0.02em]">{title}</h2>
        {hint ? <p className="mt-0.5 text-sm text-ink-faint">{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-ink-soft">{children}</p>;
}

/**
 * Живые цифры площадки — та же выборка, что на /stats.
 * Крупной идёт не «решено сегодня» (в тихий день это ноль во весь экран),
 * а «отзывов всего»; решённые и ждущие ответа стоят строкой рядом.
 */
async function LiveNumbers() {
  await connection();
  const [stats, today, t] = await Promise.all([
    getPlatformStats(),
    countResolvedToday(),
    getTranslations("web.home"),
  ]);
  const waiting = Math.max(0, stats.complaints - stats.answered);
  return (
    <section className="in in-d1 flex flex-col gap-3 rounded-3xl border border-line bg-surface p-5">
      <div>
        <span className="block text-[56px] font-extrabold leading-[0.95] tracking-[-0.035em]">
          {stats.complaints}
        </span>
        <span className="mt-0.5 block text-[15px] font-bold text-ink-soft">
          {t("totalReviews", { count: stats.complaints })}
        </span>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line pt-3">
        <Stat label={t("statResolved")} value={stats.resolved} />
        <Stat label={t("statWaiting")} value={waiting} tone="warn" />
      </dl>
      <p className="text-[13px] text-ink-faint">
        {today > 0 ? t("todayResolved", { count: today }) : t("statsNote")}
      </p>
    </section>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "warn" }) {
  return (
    <div className="min-w-0">
      <dt className="text-[13px] text-ink-faint">{label}</dt>
      <dd
        className={`text-2xl font-extrabold tracking-[-0.02em] ${
          tone === "warn" ? "text-warn" : "text-foreground"
        }`}
      >
        {value}
      </dd>
    </div>
  );
}

/** Пульс: спокойный радар или карточка всплеска (RHome / RPulse). */
async function Incidents() {
  await connection();
  const [incidents, t] = await Promise.all([listActiveIncidents(5), getTranslations("web.home")]);
  if (!incidents.length) {
    return (
      <div className="flex items-center gap-3.5 rounded-3xl bg-surface p-4">
        <span aria-hidden className="relative grid size-11 flex-none place-items-center text-ok">
          <span className="rip" />
          <span className="rip rip-2" />
          <span className="size-3.5 rounded-full bg-ok" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-bold">{t("calmTitle")}</span>
          <span className="text-[13px] text-ink-soft">{t("calmSub")}</span>
        </span>
      </div>
    );
  }
  return (
    <div className="rounded-3xl border border-danger/25 bg-danger-soft p-4" role="status">
      <div className="flex items-center gap-3">
        <span aria-hidden className="relative grid size-11 flex-none place-items-center text-danger">
          <span className="rip" />
          <span className="rip rip-2" />
          <span className="size-3.5 rounded-full bg-danger" />
        </span>
        <span className="text-xs font-extrabold uppercase tracking-[0.06em] text-danger">
          {t("massTag")}
        </span>
      </div>
      <ul className="mt-1 flex flex-col">
        {incidents.map((i) => (
          <li
            key={i.id}
            className="flex items-baseline justify-between gap-3 border-t border-line py-2.5 first:border-t-0"
          >
            <span className="font-semibold">{i.companyName}</span>
            <span className="text-right text-sm">
              <span className="font-bold text-danger">
                {t("incidentCount", { count: i.complaintsLastHour })}
              </span>
              {i.meToo ? (
                <span className="block text-xs text-ink-soft">{t("incidentMeToo", { n: i.meToo })}</span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
    </div>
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
        <h2 className="text-[22px] font-extrabold tracking-[-0.03em]">{t("banksTitle")}</h2>
        <Link href="/banks" className="text-sm font-bold text-accent hover:underline">
          {t("banksAll")} →
        </Link>
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <Panel title={t("bestTitle")} hint={t("bestHint")}>
          {best.length ? (
            <ol className="flex flex-col">
              {best.map((c) => (
                <li key={c.id} className="flex flex-col gap-2.5 border-t border-line py-3 first:border-t-0">
                  <div className="flex items-center gap-3">
                    <span
                      aria-hidden
                      className="grid size-10 flex-none place-items-center rounded-full bg-surface-soft font-extrabold"
                    >
                      {c.name.charAt(0)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <Link
                        href={`/company/${c.slug}`}
                        className="block truncate font-semibold hover:text-accent"
                      >
                        {c.name}
                      </Link>
                      <span className="text-[12.5px] text-ink-faint">
                        {t("score")} {format.number(c.score, { maximumFractionDigits: 0 })} ·{" "}
                        {t("casesCount", { count: c.complaints })}
                      </span>
                    </span>
                    {hasEnoughCases(c.complaints) ? (
                      <span className="text-2xl font-extrabold tabular-nums tracking-[-0.03em]">
                        {Math.round((c.resolved / c.complaints) * 100)}
                        <span className="text-sm font-bold text-ink-faint">%</span>
                      </span>
                    ) : (
                      <span className="whitespace-nowrap text-sm text-ink-faint">{t("lowData")}</span>
                    )}
                  </div>
                  {/* Дорожку рисуем только когда есть что налить: пустая читается как «решено 0%». */}
                  {hasEnoughCases(c.complaints) ? (
                    <div className="h-2 overflow-hidden rounded-[4px] bg-white/10" aria-hidden>
                      <div
                        className="grow h-full rounded-[4px] bg-gradient-to-r from-orchid to-accent"
                        style={{ width: `${Math.round((c.resolved / c.complaints) * 100)}%` }}
                      />
                    </div>
                  ) : null}
                </li>
              ))}
            </ol>
          ) : (
            <Empty>{t("bestEmpty")}</Empty>
          )}
        </Panel>
        <Panel title={t("silentTitle")} hint={t("silentHint")}>
          {silent.length ? (
            <ol className="flex flex-col">
              {silent.map((c) => (
                <li key={c.id} className="flex items-center gap-3 border-t border-line py-3 first:border-t-0">
                  <span
                    aria-hidden
                    className="grid size-10 flex-none place-items-center rounded-full bg-surface-soft font-extrabold text-ink-soft"
                  >
                    {c.name.charAt(0)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <Link
                      href={`/company/${c.slug}`}
                      className="block truncate font-semibold hover:text-accent"
                    >
                      {c.name}
                    </Link>
                    {c.medianWaitHours !== null ? (
                      <span className="text-[12.5px] text-ink-faint">
                        {formatDurationWith(tu, c.medianWaitHours * HOUR_MS)}
                      </span>
                    ) : null}
                  </span>
                  <span className="text-right">
                    <span className="block text-xl font-extrabold tabular-nums leading-none text-danger">
                      {c.unanswered}
                    </span>
                    <span className="text-xs text-danger/80">{t("unansweredLabel")}</span>
                  </span>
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
    // Главная — по весу дела (сумма, чек, дата, доверие, «у меня так же») с затуханием;
    // /feed остаётся хронологической.
    listPublicComplaints({ perPage: 10, sort: "weight" }),
    getTranslations("web.feed"),
  ]);
  if (!items.length) {
    return (
      <p className="rounded-3xl border border-line bg-surface p-8 text-center text-ink-soft">
        {t("empty")}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      {items.map((c, i) => (
        <ComplaintCard key={c.number} complaint={c} now={now} index={i} />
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
          <div className="h-[5px] overflow-hidden rounded-full bg-white/10">
            <div
              className="grow h-full rounded-full bg-gradient-to-r from-orchid to-accent"
              style={{ width: `${(x.count / max) * 100}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
