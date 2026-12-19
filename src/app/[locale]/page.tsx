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
      {/*
       * Две колонки, как газетная полоса: слева заявление и лента, справа врезки с цифрами.
       * На телефоне обёртки колонок растворяются (contents), и порядок задаёт order:
       * заявление → цифры → «что сломалось» → лента → рейтинг → темы.
       */}
      <div className="flex flex-col gap-8 md:grid md:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] md:items-start md:gap-x-12">
        <div className="contents md:flex md:min-w-0 md:flex-col md:gap-11">
          <section className="order-1 flex min-w-0 flex-col gap-4">
            <h1 className="max-w-[15ch] text-balance text-[2.125rem] font-extrabold leading-[1.04] tracking-[-0.035em] sm:text-5xl md:text-[3.5rem]">
              {t("title")}
            </h1>
            <p className="max-w-[54ch] text-pretty text-base leading-relaxed text-ink-soft sm:text-[17px]">
              {t("lead")}
            </p>

            {/* Две двери: клиенту — оставить отзыв, компании — кабинет. Главная из них одна. */}
            <div className="flex items-center gap-3 pt-1">
              <Link
                href="/new"
                className="pr inline-flex h-[52px] flex-1 items-center justify-center rounded-full bg-primary px-6 text-base font-extrabold text-primary-ink sm:flex-none"
              >
                {t("cta")}
              </Link>
              <Link
                href="/business"
                className="pr hidden h-[52px] items-center justify-center rounded-full border border-line px-6 text-base font-bold hover:bg-surface sm:inline-flex"
              >
                {t("forBusiness")}
              </Link>
            </div>
            <p className="-mt-1 text-sm leading-relaxed text-ink-soft">
              {t("ctaHint")}.{" "}
              {bot ? (
                <a href={bot} className="font-semibold text-accent underline-offset-4 hover:underline">
                  {t("ctaBot")}
                </a>
              ) : null}
            </p>
            {/* На телефоне вторая дверь — строкой: в нижней панели раздела для компаний нет. */}
            <Link
              href="/business"
              className="-my-2 w-fit py-2 text-sm font-bold underline decoration-ink-faint underline-offset-4 sm:hidden"
            >
              {t("forBusiness")}
            </Link>

            <div className="max-w-md pt-1">
              <CompanySearchForm />
            </div>
          </section>

          <section className="order-4 flex min-w-0 flex-col">
            <SectionHead title={t("feedTitle")} href="/feed" more={t("feedAll")} level="main" />
            <Suspense fallback={<BlockSkeleton lines={4} />}>
              <LiveFeed />
            </Suspense>
          </section>
        </div>

        <div className="contents md:flex md:min-w-0 md:flex-col md:gap-9 md:pt-3">
          <Suspense fallback={<BlockSkeleton lines={1} />}>
            <LiveNumbers />
          </Suspense>
          {/* Якорь «Что сломалось сейчас»: на него ссылаются страницы сигналов (/#now). */}
          <section id="now" className="order-3 flex scroll-mt-24 flex-col">
            <SectionHead title={t("incidentsTitle")} />
            <Suspense fallback={<BlockSkeleton lines={1} />}>
              <Incidents />
            </Suspense>
          </section>
          <Suspense fallback={<BlockSkeleton lines={4} />}>
            <RatingBlocks />
          </Suspense>
          <section className="order-6 flex flex-col">
            <SectionHead title={t("trendsTitle")} />
            <Suspense fallback={<BlockSkeleton lines={3} />}>
              <Trends />
            </Suspense>
          </section>
        </div>
      </div>
    </SiteShell>
  );
}

/** Заголовок раздела на линейке: вместо рамки вокруг блока. */
function SectionHead({
  title,
  hint,
  href,
  more,
  level = "side",
}: {
  title: string;
  hint?: string;
  href?: "/feed" | "/banks";
  more?: string;
  level?: "main" | "side";
}) {
  return (
    <div className="mb-2 border-t-2 border-foreground pt-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <h2
          className={`font-extrabold tracking-[-0.025em] ${level === "main" ? "text-2xl" : "text-xl"}`}
        >
          {title}
        </h2>
        {href && more ? (
          <Link
            href={href}
            className="-my-2 flex-none py-2 text-sm font-bold text-accent underline-offset-4 hover:underline"
          >
            {more}
          </Link>
        ) : null}
      </div>
      {hint ? <p className="mt-1 text-pretty text-sm leading-snug text-ink-soft">{hint}</p> : null}
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="py-2 text-[15px] text-ink-soft">{children}</p>;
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
    <section className="order-2 flex flex-col">
      {/* Цифры как в выписке: на широком экране строками (подпись слева, число справа), на телефоне — в ряд. */}
      <dl className="grid grid-cols-3 gap-x-4 border-t-2 border-foreground pt-2.5 md:block md:pt-0">
        <Stat label={t("statTotal")} value={stats.complaints} />
        <Stat label={t("statWaiting")} value={waiting} tone="warn" />
        <Stat label={t("statResolved")} value={stats.resolved} />
      </dl>
      {today > 0 ? (
        <p className="mt-2.5 border-t border-line pt-2.5 text-sm text-ink-soft md:mt-0">
          {t("todayResolved", { count: today })}
        </p>
      ) : null}
    </section>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "warn" }) {
  return (
    <div className="flex min-w-0 flex-col-reverse gap-1 md:flex-row md:items-baseline md:justify-between md:gap-4 md:border-t md:border-line md:py-2.5 md:first:border-t-0">
      <dt className="text-[13px] leading-tight text-ink-soft md:text-[15px]">{label}</dt>
      <dd
        className={`text-2xl font-extrabold leading-none tracking-[-0.02em] md:text-[22px] ${
          tone === "warn" ? "text-warn" : "text-foreground"
        }`}
      >
        {value}
      </dd>
    </div>
  );
}

/** Пульс: одна спокойная строка или список всплесков. Радар мигает, только когда что-то сломалось. */
async function Incidents() {
  await connection();
  const [incidents, t] = await Promise.all([listActiveIncidents(5), getTranslations("web.home")]);
  if (!incidents.length) {
    return (
      <p className="flex items-baseline gap-2.5 py-1 text-[15px] text-ink-soft">
        <span aria-hidden className="size-2 flex-none translate-y-[-1px] rounded-full bg-ok" />
        {t("incidentsEmpty")}
      </p>
    );
  }
  return (
    <div role="status">
      <p className="flex items-center gap-2.5 py-1 text-[15px] font-bold text-danger">
        <span aria-hidden className="relative grid size-4 flex-none place-items-center">
          <span className="rip" />
          <span className="size-2 rounded-full bg-danger" />
        </span>
        {t("massTag")}
      </p>
      <ul className="flex flex-col">
        {incidents.map((i) => (
          <li key={i.id} className="flex items-baseline justify-between gap-3 border-t border-line py-2.5">
            <span className="min-w-0 truncate font-bold">{i.companyName}</span>
            <span className="flex-none text-right text-sm">
              <span className="font-bold text-danger">
                {t("incidentCount", { count: i.complaintsLastHour })}
              </span>
              {i.meToo ? (
                <span className="block text-[13px] text-ink-soft">{t("incidentMeToo", { n: i.meToo })}</span>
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
    <>
      <section className="order-5 flex flex-col">
        <SectionHead title={t("bestTitle")} hint={t("bestHint")} href="/banks" more={t("banksAll")} />
        {best.length ? (
          <ol className="flex flex-col">
            {best.map((c, i) => {
              const enough = hasEnoughCases(c.complaints);
              const share = enough ? c.resolved / c.complaints : null;
              return (
                <li key={c.id} className="relative border-t border-line py-2.5 first:border-t-0">
                  <div className="flex items-baseline gap-3">
                    <span className="w-4 flex-none text-sm font-bold tabular-nums text-ink-faint">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <Link
                        href={`/company/${c.slug}`}
                        className="block truncate font-bold after:absolute after:inset-0 hover:text-accent"
                      >
                        {c.name}
                      </Link>
                      <span className="block text-[13px] text-ink-soft">
                        {t("casesCount", { count: c.complaints })}
                        {share === null
                          ? `, ${t("lowData")}`
                          : `, ${t("resolvedShare", { pct: format.number(share, { style: "percent" }) })}`}
                      </span>
                    </span>
                    <span className="flex-none text-right leading-none">
                      <span
                        className={`block text-[22px] font-extrabold tracking-[-0.03em] ${
                          enough ? "" : "text-ink-soft"
                        }`}
                      >
                        {format.number(c.score, { maximumFractionDigits: 0 })}
                      </span>
                      <span className="text-[11px] font-bold text-ink-faint">{t("score")}</span>
                    </span>
                  </div>
                  {/* Дорожку рисуем только когда есть что налить: пустая читается как «решено 0%». */}
                  {share !== null ? (
                    <div className="ml-7 mt-2 h-[3px] bg-white/10" aria-hidden>
                      <div className="h-full bg-accent" style={{ width: `${Math.round(share * 100)}%` }} />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>
        ) : (
          <Empty>{t("bestEmpty")}</Empty>
        )}
      </section>

      <section className="order-5 flex flex-col">
        <SectionHead title={t("silentTitle")} hint={t("silentHint")} />
        {silent.length ? (
          <ol className="flex flex-col">
            {silent.map((c) => (
              <li
                key={c.id}
                className="relative flex items-baseline gap-3 border-t border-line py-2.5 first:border-t-0"
              >
                <span className="min-w-0 flex-1">
                  <Link
                    href={`/company/${c.slug}`}
                    className="block truncate font-bold after:absolute after:inset-0 hover:text-accent"
                  >
                    {c.name}
                  </Link>
                  {c.medianWaitHours !== null ? (
                    <span className="block text-[13px] text-ink-soft">
                      {formatDurationWith(tu, c.medianWaitHours * HOUR_MS)}
                    </span>
                  ) : null}
                </span>
                <span className="flex-none whitespace-nowrap text-[15px] font-bold text-danger">
                  {t("unanswered", { count: c.unanswered })}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <Empty>{t("silentEmpty")}</Empty>
        )}
      </section>
    </>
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
    return <Empty>{t("empty")}</Empty>;
  }
  return (
    <div className="flex flex-col">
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
    <ul className="flex flex-col">
      {trends.map((x) => (
        <li key={x.topicUz} className="py-2">
          <div className="flex items-baseline justify-between gap-3 text-[15px]">
            <span className="min-w-0">{locale === "ru" ? x.topicRu : x.topicUz}</span>
            <span className="flex-none font-extrabold">{x.count}</span>
          </div>
          <div className="mt-1.5 h-[3px] bg-white/10" aria-hidden>
            <div className="h-full bg-accent" style={{ width: `${(x.count / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
