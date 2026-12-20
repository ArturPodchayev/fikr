import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import { requestNow } from "@/server/public/time";
import type { Locale } from "next-intl";
import { getFormatter, getLocale, getTranslations, setRequestLocale } from "next-intl/server";
import { ComplaintCard } from "@/components/site/complaint-card";
import { CompanySearchForm } from "@/components/site/company-search-form";
import { LiveCount, LiveRefresh } from "@/components/site/live";
import { MaskWords } from "@/components/site/mask-words";
import { BlockSkeleton, botStartUrl, SiteShell } from "@/components/site/site-shell";
import { Link } from "@/i18n/navigation";
import { formatDurationWith, HOUR_MS } from "@/lib/duration";
import { MeTooButton } from "@/components/site/me-too-button";
import { clientEnv } from "@/env";
import { listActiveIncidents, votedIncidents, voterKeysFor } from "@/server/incidents";
import { getCurrentUser } from "@/server/users/auth";
import { countResolvedToday, listPublicComplaints, topicTrends } from "@/server/public/complaints";
import { getPlatformStats } from "@/server/public/platform";
import { getRatings } from "@/server/public/stats";
import { hasEnoughCases } from "@/server/ratings/score";

export default async function Home({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const t = await getTranslations("web.home");
  const tp = await getTranslations("web.pulse");
  const bot = botStartUrl();

  return (
    <SiteShell>
      {/* Раз в 20 с подтягивает новые отзывы, ответы и цифры «Сейчас». */}
      <LiveRefresh />
      {/*
       * Две колонки, как газетная полоса: слева заявление и лента, справа врезки с цифрами.
       * На телефоне обёртки колонок растворяются (contents), и порядок задаёт order:
       * заявление → цифры → «что сломалось» → рейтинг → «кто молчит» → темы → лента.
       */}
      <div className="flex flex-col gap-8 md:grid md:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] md:items-start md:gap-x-12">
        <div className="contents md:flex md:min-w-0 md:flex-col md:gap-11">
          <section className="order-1 flex min-w-0 flex-col gap-4">
            <h1 className="max-w-[17ch] text-balance text-[2rem] font-extrabold leading-[1.06] tracking-[-0.03em] sm:text-[2.5rem] md:text-[2.75rem]">
              <MaskWords text={t("title")} />
            </h1>
            <p className="max-w-[54ch] text-pretty text-base leading-relaxed text-ink-soft sm:text-[17px]">
              {t("lead")}
            </p>

            {/* Две двери: клиенту — оставить отзыв, компании — кабинет. Главная из них одна. */}
            <div className="flex items-center gap-3 pt-1">
              <Link
                href="/new"
                className="pr inline-flex h-11 flex-1 items-center justify-center rounded-[10px] bg-primary px-6 text-[15px] font-semibold text-primary-ink sm:flex-none"
              >
                {t("cta")}
              </Link>
              <Link
                href="/business"
                className="pr hidden h-11 items-center justify-center rounded-[10px] border border-line-strong bg-surface px-6 text-[15px] font-semibold sm:inline-flex"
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
            {/* Экран для сцены: все банки живой сеткой. */}
            <Link
              href="/pulse"
              className="-my-3 inline-flex w-fit items-center gap-2 py-3 text-sm font-semibold text-accent underline-offset-4 hover:underline"
            >
              <span aria-hidden className="size-2 rounded-full bg-danger" />
              {tp("homeLink")} →
            </Link>
          </section>

          <section className="order-7 flex min-w-0 flex-col">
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
          className={`font-semibold tracking-[-0.02em] ${level === "main" ? "text-xl" : "text-[17px]"}`}
        >
          {title}
        </h2>
        {href && more ? (
          <Link
            href={href}
            className="-my-2 flex-none py-2 text-[13px] font-semibold text-accent underline-offset-4 hover:underline"
          >
            {more}
          </Link>
        ) : null}
      </div>
      {hint ? (
        <p className="mt-1 text-pretty text-[13px] leading-snug text-ink-faint">{hint}</p>
      ) : null}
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
  const [stats, today, t, locale] = await Promise.all([
    getPlatformStats(),
    countResolvedToday(),
    getTranslations("web.home"),
    getLocale(),
  ]);
  const waiting = Math.max(0, stats.complaints - stats.answered);
  return (
    <section className="order-2 flex flex-col">
      {/* Три числа в ряд: сколько отзывов, сколько ждут ответа, сколько решено. */}
      <dl className="grid grid-cols-3 gap-x-4 border-t-2 border-foreground pt-2.5">
        <Stat label={t("statTotal")} value={stats.complaints} locale={locale} />
        <Stat label={t("statWaiting")} value={waiting} tone="warn" locale={locale} />
        <Stat label={t("statResolved")} value={stats.resolved} tone="ok" locale={locale} />
      </dl>
      {today > 0 ? (
        <p className="mt-2.5 border-t border-line pt-2.5 text-sm text-ink-soft">
          {t("todayResolved", { count: today })}
        </p>
      ) : null}
    </section>
  );
}

/** Число в карточке: 600 и без tabular-nums — у Onest табличная единица рвёт строку. */
function Stat({ label, value, tone, locale }: { label: string; value: number; tone?: "warn" | "ok"; locale: string }) {
  return (
    <div className="flex min-w-0 flex-col-reverse gap-1">
      <dt className="text-[13px] leading-tight text-ink-soft">{label}</dt>
      <dd
        className={`text-[26px] font-semibold leading-none tracking-[-0.02em] ${
          tone === "warn" ? "text-warn" : tone === "ok" ? "text-ok" : "text-foreground"
        }`}
      >
        <LiveCount value={value} text={String(value)} locale={locale} />
      </dd>
    </div>
  );
}

/** Пульс: одна спокойная строка или список всплесков. Радар мигает, только когда что-то сломалось. */
async function Incidents() {
  await connection();
  const [incidents, t, tm, user] = await Promise.all([
    listActiveIncidents(5),
    getTranslations("web.home"),
    getTranslations("web.meToo"),
    getCurrentUser(),
  ]);
  const voted = user ? await votedIncidents(voterKeysFor(user), incidents.map((i) => i.id)) : new Set<string>();
  const botName = clientEnv.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME;
  if (!incidents.length) {
    return (
      <p className="flex items-baseline gap-2.5 py-1 text-[15px] text-ink-soft">
        <span aria-hidden className="size-2 flex-none translate-y-[-1px] rounded-full bg-ok" />
        {t("incidentsEmpty")}
      </p>
    );
  }
  return (
    // Всплеск — единственная карточка на главной: левая полоса 3px цветом «ждёт ответа».
    <div
      role="status"
      className="border border-line border-l-[3px] border-l-warn bg-surface px-4 py-3"
    >
      <p className="flex items-center gap-2.5 text-[15px] font-semibold text-warn">
        <span aria-hidden className="size-2 flex-none rounded-full bg-warn" />
        {t("massTag")}
      </p>
      <ul className="flex flex-col">
        {incidents.map((i) => (
          <li
            key={i.id}
            className="mt-2.5 flex items-center justify-between gap-3 border-t border-line pt-2.5"
          >
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-semibold">{i.companyName}</span>
              <span className="text-[13px] text-ink-soft">{t("incidentCount", { count: i.complaintsLastHour })}</span>
            </span>
            <MeTooButton
              incidentId={i.id}
              count={i.meToo}
              voted={voted.has(i.id)}
              botHref={botName ? `https://t.me/${botName}?start=me2_${i.id}` : null}
              labels={{ idle: tm("idle"), done: tm("done") }}
              size="sm"
            />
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
      <section className="order-4 flex flex-col">
        <SectionHead title={t("bestTitle")} hint={t("bestHint")} href="/banks" more={t("banksAll")} />
        {best.length ? (
          <ol className="flex flex-col">
            {best.slice(0, 3).map((c, i) => {
              const enough = hasEnoughCases(c.complaints);
              const share = enough ? c.resolved / c.complaints : null;
              return (
                <li key={c.id} className="relative border-t border-line py-2.5 first:border-t-0">
                  <div className="flex items-baseline gap-3">
                    <span className="w-4 flex-none text-sm font-semibold text-ink-faint">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <Link
                        href={`/company/${c.slug}`}
                        className="block truncate font-semibold after:absolute after:inset-0 hover:text-accent"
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
                        className={`block text-[22px] font-semibold tracking-[-0.03em] ${
                          enough ? (i === 0 ? "text-accent" : "") : "text-ink-soft"
                        }`}
                      >
                        {format.number(c.score, { maximumFractionDigits: 0 })}
                      </span>
                      <span className="text-[11px] font-semibold text-ink-faint">{t("score")}</span>
                    </span>
                  </div>
                  {/* Полоска под строкой: доля решённых. Орхидея — только у лидера. */}
                  {share !== null ? (
                    <div className="ml-7 mt-2 h-[3px] bg-line" aria-hidden>
                      <div
                        className={`h-full ${i === 0 ? "bg-accent" : "bg-line-strong"}`}
                        style={{ width: `${Math.round(share * 100)}%` }}
                      />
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
          // Антирейтинг — красными чипами: счёт без ответа важнее подробностей.
          <ul className="flex flex-wrap gap-2 pt-0.5">
            {silent.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/company/${c.slug}`}
                  title={
                    c.medianWaitHours === null
                      ? undefined
                      : formatDurationWith(tu, c.medianWaitHours * HOUR_MS)
                  }
                  className="pr inline-flex items-center gap-1.5 rounded-full bg-danger-soft px-3 py-1.5 text-[13px] font-semibold text-danger"
                >
                  <span className="max-w-[18ch] truncate">{c.name}</span>
                  <span className="opacity-70">{t("unanswered", { count: c.unanswered })}</span>
                </Link>
              </li>
            ))}
          </ul>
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
            <span className="flex-none font-semibold">{x.count}</span>
          </div>
          <div className="mt-1.5 h-[3px] bg-line" aria-hidden>
            <div className="h-full bg-line-strong" style={{ width: `${(x.count / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
