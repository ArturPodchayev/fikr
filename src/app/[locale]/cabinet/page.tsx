import { Suspense, type CSSProperties } from "react";
import { connection } from "next/server";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { StatusPill } from "@/components/cabinet/badges";
import {
  LevelShield,
  ProgressBar,
  RankDonut,
  TopicBars,
  TrendBadge,
  type GoodWhen,
  type TopicBarView,
} from "@/components/cabinet/dashboard-cards";
import { CardsDashboard } from "@/components/cabinet/cards-dashboard";
import { LiveTimer } from "@/components/cabinet/live-timer";
import { CabinetShell, CabinetSkeleton } from "@/components/cabinet/shell";
import { Card, Metric, SectionTitle } from "@/components/cabinet/ui";
import { CountUp } from "@/components/motion";
import { Link } from "@/i18n/navigation";
import { formatDurationWith, HOUR_MS } from "@/lib/duration";
import { cardSystemOf } from "@/server/cabinet/cards";
import { getCompanyDashboard, type Metric as MetricValue } from "@/server/cabinet/dashboard";
import { defaultSegment, getMarketPlaque } from "@/server/cabinet/market";
import { getQueue } from "@/server/cabinet/queue";
import { visit } from "@/server/cabinet/onboarding";
import { OLD_CASE_DAYS } from "@/server/cabinet/metrics";
import { requestNow } from "@/server/public/time";
import { audienceFromQuery, segmentForAudience } from "@/server/ai/audience";
import { requireMember, toLocale } from "./guard";

type Props = PageProps<"/[locale]/cabinet">;

export default function DashboardPage(props: Props) {
  return (
    <Suspense fallback={<CabinetSkeleton />}>
      <Dashboard {...props} />
    </Suspense>
  );
}

/**
 * Обзор отвечает на один вопрос: что требует ответа сейчас и как мы выглядим
 * против рынка. Рейтинг, аналитика и достижения — отдельными страницами по ссылкам.
 */
async function Dashboard({ params, searchParams }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await connection();
  const member = await requireMember(locale);
  const audience = audienceFromQuery((await searchParams).aud, member.defaultAudience);

  // Платёжной системе дашборд компании не про что: своих отзывов у неё нет,
  // есть упоминания её карт в отзывах о чужих приложениях.
  const system = cardSystemOf(member.companySlug);
  if (system) return <CardsDashboard member={member} system={system} />;

  const now = new Date();
  // Плашка — по сегменту среза, а в режиме «Все» по тому, где у банка больше
  // данных: его и откроет «Подробнее».
  const segment = segmentForAudience(audience) ?? (await defaultSegment(member.companySlug));
  const [data, plaque, queue, nowIso, since] = await Promise.all([
    getCompanyDashboard(member.companyId, member.categoryId, now, audience),
    getMarketPlaque(member.companySlug, segment),
    getQueue(member.companyId, { page: 1, audience }),
    requestNow(),
    visit(member.id, member.companyId, audience),
  ]);

  const t = await getTranslations("cabinet.dash");
  const tq = await getTranslations("cabinet.queue");
  const tu = await getTranslations("web.units");
  const format = await getFormatter();
  const ru = locale === "ru";

  const percent = (v: number) => format.number(v, { style: "percent", maximumFractionDigits: 0 });
  const points = (v: number) =>
    `${v > 0 ? "+" : "−"}${format.number(Math.abs(v), { style: "percent", maximumFractionDigits: 0 })}`;

  /** Плитка доли: мало данных — честное «мало данных» вместо 0 % и 100 %. */
  const shareCard = (
    label: string,
    hint: string,
    m: MetricValue,
    index: number,
    goodWhen: GoodWhen = "up",
  ) => (
    <Metric
      label={label}
      hint={hint}
      index={index}
      dim={m.value === null}
      value={
        m.value === null ? (
          t("noData")
        ) : (
          <CountUp
            value={m.value}
            text={percent(m.value)}
            locale={locale}
            options={{ style: "percent", maximumFractionDigits: 0 }}
          />
        )
      }
      delta={
        m.value === null ? null : (
          <TrendBadge trend={m.trend} goodWhen={goodWhen} text={m.trend ? points(m.trend.delta) : ""} />
        )
      }
    />
  );

  const topics: TopicBarView[] = data.topics.map((tp) => ({
    key: tp.slug ?? "none",
    name: (ru ? tp.nameRu : tp.nameUz) || t("noTopic"),
    count: tp.count,
    trend: tp.trend,
    trendText: tp.trend ? points(tp.trend.delta) : null,
  }));

  const written = format.dateTime(now, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const date = written.charAt(0).toUpperCase() + written.slice(1);
  // Одно честное объяснение на весь экран вместо одной и той же подписи под каждой плиткой.
  const thin = [data.firstResponse, data.answeredShare, data.resolvedShare].find((m) => m.value === null);
  // Горящие и рисковые — одна очередь работы, без повторов.
  const seen = new Set<string>();
  const urgent = [...queue.burning, ...queue.highRisk].filter((c) =>
    seen.has(c.id) ? false : (seen.add(c.id), true),
  );

  return (
    <CabinetShell member={member} active="dashboard" title={t("title")} subtitle={date} audience={audience}>
      {since ? (
        <Card className="flex flex-col gap-3" index={0}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <SectionTitle>{t("sinceVisit.title")}</SectionTitle>
            <p className="text-xs text-ink-soft">
              {t("sinceVisit.when", {
                when: format.relativeTime(since.since, now),
              })}
            </p>
          </div>
          <dl className="grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
            {(
              [
                ["created", since.created],
                ["unanswered", since.unanswered],
                ["burning", since.burning],
                ["alerts", since.alerts],
              ] as const
            ).map(([key, n]) => (
              <div key={key} className="rounded-2xl bg-surface-soft px-3.5 py-2.5 sm:px-4 sm:py-3">
                <dt className="text-xs font-bold text-ink-soft">{t(`sinceVisit.${key}`)}</dt>
                <dd
                  className={`text-2xl font-extrabold tabular-nums ${
                    n ? (key === "burning" || key === "alerts" ? "text-danger" : "") : "text-ink-faint"
                  }`}
                >
                  {format.number(n)}
                </dd>
              </div>
            ))}
          </dl>
          <Link href={`/cabinet/queue?aud=${audience}`} className="pr text-sm font-bold text-brand hover:underline">
            {t("sinceVisit.open")}
          </Link>
        </Card>
      ) : null}

      {plaque ? (
        <Link
          href={`/cabinet/market?aud=${audience}&seg=${plaque.segment}&period=${plaque.period}`}
          className="rz lift flex flex-wrap items-center gap-x-5 gap-y-2 rounded-3xl bg-surface p-5 shadow-card"
        >
          <p className="min-w-0 flex-1 text-sm font-semibold leading-snug">
            {t(`market.plaque.${plaque.segment}`, {
              place: plaque.ratingPlace,
              banks: plaque.banks,
              own: percent(plaque.negative),
              market: percent(plaque.marketNegative),
            })}
          </p>
          <span className="shrink-0 rounded-2xl bg-brand-soft px-4 py-2 text-sm font-bold text-brand">
            {t("market.more")}
          </span>
        </Link>
      ) : null}

      <div data-tour="kpi" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          accent
          label={t("open")}
          index={0}
          value={<CountUp value={data.open.total} text={format.number(data.open.total)} locale={locale} />}
          note={t("openOld", { days: OLD_CASE_DAYS, n: data.open.old })}
          href={
            <Link
              href={`/cabinet/queue?aud=${audience}`}
              className="pr mt-1 text-sm font-bold text-white/90 underline underline-offset-4 hover:text-white"
            >
              {t("needsAnswerLink")}
            </Link>
          }
          delta={
            data.open.newThisWeek > 0 ? (
              <span className="rounded-full bg-white/15 px-2 py-1 text-xs font-bold tabular-nums text-white">
                +{data.open.newThisWeek}
              </span>
            ) : null
          }
        />
        <Metric
          label={t("firstResponse")}
          hint={t("hints.firstResponse")}
          index={1}
          dim={data.firstResponse.value === null}
          value={
            data.firstResponse.value === null
              ? t("noData")
              : formatDurationWith(tu, data.firstResponse.value * HOUR_MS)
          }
          delta={
            <TrendBadge
              trend={data.firstResponse.trend}
              goodWhen="down"
              text={data.firstResponse.trend ? points(data.firstResponse.trend.delta) : ""}
            />
          }
        />
        {shareCard(t("answeredShare"), t("hints.answeredShare"), data.answeredShare, 2)}
        {shareCard(t("resolvedShare"), t("hints.resolvedShare"), data.resolvedShare, 3)}
      </div>

      {thin ? <p className="-mt-1 text-sm text-ink-soft">{t("lowData", { n: thin.cases })}</p> : null}

      <div className="grid items-start gap-4 lg:grid-cols-[1.7fr_1fr]">
        <Card className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <SectionTitle>{t("needsAnswer")}</SectionTitle>
            <Link href={`/cabinet/queue?aud=${audience}`} className="pr text-sm font-bold text-brand hover:underline">
              {t("needsAnswerLink")}
            </Link>
          </div>
          {urgent.length ? (
            <ul className="-mx-2 flex flex-col">
              {urgent.slice(0, 5).map((c, i) => (
                <li key={c.id} className="rz st" style={{ "--i": i } as CSSProperties}>
                  <Link
                    href={`/cabinet/c/${c.number}`}
                    className="flex flex-col gap-1.5 rounded-2xl px-2 py-2.5 transition-colors hover:bg-surface-soft sm:flex-row sm:items-start sm:gap-3"
                  >
                    <span className="shrink-0 pt-0.5 text-sm tabular-nums text-ink-soft">#{c.number}</span>
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-bold">{(ru ? c.topicRu : c.topicUz) ?? tq("noTopic")}</span>
                        <StatusPill status={c.status} />
                      </span>
                      <span className="line-clamp-1 text-sm text-ink-soft">{c.excerpt}</span>
                    </span>
                    <span className="shrink-0">
                      <LiveTimer
                        createdAt={c.createdAt.toISOString()}
                        firstResponseAt={c.firstResponseAt?.toISOString() ?? null}
                        now={nowIso}
                      />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-sm text-ink-soft">{t("needsAnswerEmpty")}</p>
          )}
        </Card>

        <div className="flex flex-col gap-4">
          <Card className="flex flex-col items-center gap-2 text-center" index={1}>
            <SectionTitle hint={t("hints.rank")}>{t("rank")}</SectionTitle>
            {data.rank ? (
              <>
                <RankDonut
                  place={data.rank.place}
                  total={data.rank.total}
                  label={t("rankOfShort", { total: data.rank.total })}
                  locale={locale}
                />
                <p className="text-sm font-semibold text-ink-soft">{t("rankOf", { total: data.rank.total })}</p>
                <p className="text-sm font-bold">
                  {data.rank.shift === null || data.rank.shift === 0
                    ? t("rankSame")
                    : t("rankShift", { n: Math.abs(data.rank.shift), dir: data.rank.shift > 0 ? "↑" : "↓" })}
                </p>
                <Link href={`/cabinet/rating?aud=${audience}`} className="pr text-sm font-bold text-brand hover:underline">
                  {t("rankLink")}
                </Link>
              </>
            ) : (
              <p className="py-8 text-sm text-ink-soft">{t("rankEmpty")}</p>
            )}
          </Card>

          <Card className="flex flex-col gap-3" index={2}>
            <SectionTitle hint={t("hints.level")}>{t("level")}</SectionTitle>
            <div className="flex items-center gap-3">
              <LevelShield step={data.level.step} className="h-10 w-auto shrink-0" />
              <p className="text-[18px] font-extrabold leading-tight tracking-[-0.02em]">
                {t(`levels.${data.level.key}`)}
                <span className="block text-xs font-bold text-ink-soft">
                  {t("levelStep", { n: data.level.step })}
                </span>
              </p>
              <span className="ml-auto text-sm font-bold tabular-nums">{percent(data.level.progress)}</span>
            </div>
            <ProgressBar value={data.level.progress} />
            <Link href={`/cabinet/achievements?aud=${audience}`} className="pr text-sm font-bold text-brand hover:underline">
              {t("levelLink")}
            </Link>
          </Card>
        </div>
      </div>

      <Card className="flex flex-col gap-3" reveal="rv">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <SectionTitle hint={t("hints.topics")}>{t("topTopics")}</SectionTitle>
          <Link href={`/cabinet/analytics?aud=${audience}`} className="pr text-sm font-bold text-brand hover:underline">
            {t("analyticsLink")}
          </Link>
        </div>
        <TopicBars topics={topics} empty={t("topicsEmpty")} />
      </Card>
    </CabinetShell>
  );
}
