import { Suspense, type CSSProperties, type ReactNode } from "react";
import { connection } from "next/server";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { StatusPill } from "@/components/cabinet/badges";
import { TrendBadge, type GoodWhen } from "@/components/cabinet/dashboard-cards";
import {
  HeroStrip,
  NegativeSparkline,
  PointsDelta,
  ShareBar,
  SpikeRow,
  TopicGapRows,
} from "@/components/cabinet/overview-blocks";
import { CardsDashboard } from "@/components/cabinet/cards-dashboard";
import { LiveTimer } from "@/components/cabinet/live-timer";
import { CabinetShell, CabinetSkeleton } from "@/components/cabinet/shell";
import { Card, Metric, SectionTitle } from "@/components/cabinet/ui";
import { CountUp } from "@/components/motion";
import { Link } from "@/i18n/navigation";
import { formatDurationWith, HOUR_MS } from "@/lib/duration";
import { cardSystemOf } from "@/server/cabinet/cards";
import { getCompanyDashboard, type Metric as MetricValue } from "@/server/cabinet/dashboard";
import { defaultSegment, getMarketOverview } from "@/server/cabinet/market";
import { getOverview } from "@/server/cabinet/overview";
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

/** Сколько отзывов из очереди показываем на обзоре. */
const URGENT_SHOWN = 5;
/** Сколько тем сравниваем с рынком. */
const TOPICS_SHOWN = 5;

/**
 * Обзор отвечает на один вопрос: как мы выглядим против рынка и что требует
 * ответа прямо сейчас. Сверху вниз: место и негатив против рынка, четыре
 * показателя, очередь, всплески, темы и тренд негатива. Все цифры — через
 * срез «Физлица / Бизнес / Все» в шапке.
 *
 * Рейтинг отрасли, аналитика по неделям и достижения — отдельными страницами
 * ссылками внизу: на обзоре они отвечали на тот же вопрос второй раз.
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
  // Сегмент рынка — по срезу кабинета, а в режиме «Все» по тому, где у банка
  // больше данных: его и откроет «Подробнее».
  const segment = segmentForAudience(audience) ?? (await defaultSegment(member.companySlug));
  const [data, market, extra, queue, nowIso, since] = await Promise.all([
    getCompanyDashboard(member.companyId, member.categoryId, now, audience),
    getMarketOverview(member.companySlug, segment),
    getOverview(member.companyId, now, audience),
    getQueue(member.companyId, { page: 1, audience }),
    requestNow(),
    visit(member.id, member.companyId, audience),
  ]);

  const t = await getTranslations("cabinet.dash");
  const tq = await getTranslations("cabinet.queue");
  const tc = await getTranslations("cabinet.market.cat");
  const tu = await getTranslations("web.units");
  const format = await getFormatter();
  const ru = locale === "ru";

  const percent = (v: number) => format.number(v, { style: "percent", maximumFractionDigits: 0 });
  const points = (v: number) =>
    `${v > 0 ? "+" : "−"}${format.number(Math.abs(v), { style: "percent", maximumFractionDigits: 0 })}`;
  const day = (date: string) =>
    format.dateTime(new Date(`${date}T00:00:00Z`), { day: "numeric", month: "short", timeZone: "UTC" });

  /** Плитка доли: мало данных — честное «мало данных» вместо 0 % и 100 %. */
  const shareCard = (
    label: string,
    hint: string,
    m: MetricValue | { value: number | null; trend: MetricValue["trend"] },
    index: number,
    goodWhen: GoodWhen = "up",
    extras: { note?: string; bar?: ReactNode } = {},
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
      bar={extras.bar}
      note={extras.note}
      delta={
        m.value === null ? null : (
          <TrendBadge trend={m.trend} goodWhen={goodWhen} text={m.trend ? points(m.trend.delta) : ""} />
        )
      }
    />
  );

  const written = format.dateTime(now, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const date = written.charAt(0).toUpperCase() + written.slice(1);
  // Одно честное объяснение на весь экран вместо одной и той же подписи под каждой плиткой.
  const thin = data.firstResponse.value === null ? data.firstResponse : null;
  // Горящие и рисковые — одна очередь работы, без повторов.
  const seen = new Set<string>();
  const urgent = [...queue.burning, ...queue.highRisk].filter((c) =>
    seen.has(c.id) ? false : (seen.add(c.id), true),
  );

  const replies = extra.replies;
  const promises = extra.promises;
  const gaps = market ? market.gaps.slice(0, TOPICS_SHOWN) : [];
  const trend = market?.trend;

  return (
    <CabinetShell member={member} active="dashboard" title={t("title")} subtitle={date} audience={audience}>
      {market ? (
        <HeroStrip
          place={market.plaque.ratingPlace}
          total={t("hero.of", { banks: market.plaque.banks })}
          placeLabel={t(`hero.place.${market.plaque.segment}`)}
          negative={percent(market.plaque.negative)}
          negativeLabel={t("hero.negative")}
          marketLabel={t("hero.market", { market: percent(market.plaque.marketNegative) })}
          own={market.plaque.negative}
          market={market.plaque.marketNegative}
          source={t(`hero.source.${market.plaque.period}`)}
          more={t("market.more")}
          href={`/cabinet/market?aud=${audience}&seg=${market.plaque.segment}&period=${market.plaque.period}`}
          delta={
            <PointsDelta
              delta={market.prevNegative === null ? null : market.plaque.negative - market.prevNegative}
              text={
                market.prevNegative === null
                  ? ""
                  : t("hero.delta", { delta: points(market.plaque.negative - market.prevNegative) })
              }
              empty={t("hero.noPrev")}
            />
          }
        />
      ) : null}

      <div data-tour="kpi" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          accent
          label={t("open")}
          index={0}
          value={<CountUp value={data.open.total} text={format.number(data.open.total)} locale={locale} />}
          note={t("openBurning", { burning: queue.burning.length, days: OLD_CASE_DAYS, n: data.open.old })}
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
        {shareCard(t("substantive"), t("hints.substantive"), { value: replies.share, trend: replies.trend }, 2, "up", {
          note:
            replies.checked > 0
              ? t("substantiveNote", { formal: replies.formal + replies.dataRequest, checked: replies.checked })
              : t("substantiveEmpty"),
          bar: (
            <ShareBar
              title={t("substantiveNote", {
                formal: replies.formal + replies.dataRequest,
                checked: replies.checked,
              })}
              parts={[
                { key: "substantive", value: replies.substantive, color: "var(--brand)" },
                { key: "clarification", value: replies.clarification, color: "var(--ink-faint)" },
                { key: "formal", value: replies.formal, color: "var(--warn)" },
                { key: "data_request", value: replies.dataRequest, color: "var(--danger)" },
              ]}
            />
          ),
        })}
        {shareCard(t("keptWord"), t("hints.keptWord"), { value: promises.share, trend: promises.trend }, 3, "up", {
          note:
            promises.promised > 0
              ? t("keptNote", { overdue: promises.overdue, promised: promises.promised })
              : t("keptEmpty"),
        })}
      </div>

      {thin ? <p className="-mt-1 text-sm text-ink-soft">{t("lowData", { n: thin.cases })}</p> : null}

      <div className="grid items-start gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Card className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <SectionTitle>{t("needsAnswer")}</SectionTitle>
            <Link href={`/cabinet/queue?aud=${audience}`} className="pr text-sm font-bold text-brand hover:underline">
              {t("needsAnswerLink")}
            </Link>
          </div>

          {since ? (
            <dl className="grid grid-cols-2 gap-2 rounded-2xl bg-surface-soft px-3 py-2.5 sm:grid-cols-4">
              {(
                [
                  ["created", since.created],
                  ["unanswered", since.unanswered],
                  ["burning", since.burning],
                  ["alerts", since.alerts],
                ] as const
              ).map(([key, n]) => (
                <div key={key} className="flex items-baseline gap-1.5">
                  <dd
                    className={`text-lg font-extrabold tabular-nums ${
                      n ? (key === "burning" || key === "alerts" ? "text-danger" : "") : "text-ink-faint"
                    }`}
                  >
                    {format.number(n)}
                  </dd>
                  <dt className="min-w-0 text-[11px] font-bold leading-tight text-ink-soft">
                    {t(`sinceVisit.${key}`)}
                  </dt>
                </div>
              ))}
            </dl>
          ) : null}

          {urgent.length ? (
            <ul className="-mx-2 flex flex-col">
              {urgent.slice(0, URGENT_SHOWN).map((c, i) => (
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

        <Card className="flex flex-col gap-3" index={1}>
          <SectionTitle hint={t("hints.spikes")}>{t("spikes")}</SectionTitle>
          {extra.spikes.length ? (
            <ul className="-mx-2 flex flex-col">
              {extra.spikes.map((spike, i) => (
                <li key={spike.id} className="rz st" style={{ "--i": i } as CSSProperties}>
                  <SpikeRow
                    topic={(ru ? spike.topicRu : spike.topicUz) ?? tq("noTopic")}
                    when={format.relativeTime(spike.startedAt, now)}
                    counts={t("spikeCounts", { n: spike.complaints, meToo: spike.meToo })}
                    live={spike.endedAt === null}
                    liveLabel={t("spikeLive")}
                    href={`/cabinet/queue?aud=${audience}${spike.topicSlug ? `&topic=${spike.topicSlug}` : ""}`}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-sm text-ink-soft">{t("spikesEmpty")}</p>
          )}
        </Card>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[1.3fr_1fr]">
        <Card className="flex flex-col gap-3" reveal="rv">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <SectionTitle hint={t("hints.gaps")}>{t("gaps")}</SectionTitle>
            <Link
              href={`/cabinet/market?aud=${audience}&seg=${segment}`}
              className="pr text-sm font-bold text-brand hover:underline"
            >
              {t("gapsLink")}
            </Link>
          </div>
          {gaps.length && market ? (
            <TopicGapRows
              gaps={gaps}
              nameOf={(category) => tc(category)}
              percent={percent}
              points={points}
              marketLabel={t("gapsMarket")}
              noMarket={t("gapsNoMarket")}
              countLabel={(n) => t("gapsCount", { n })}
              hrefOf={(category) =>
                `/cabinet/market?aud=${audience}&seg=${market.plaque.segment}&period=${market.plaque.period}&cell=${encodeURIComponent(`${market.plaque.bankName}|${category}`)}`
              }
            />
          ) : (
            <p className="py-6 text-sm text-ink-soft">{t("gapsEmpty")}</p>
          )}
        </Card>

        <Card className="flex flex-col gap-3" reveal="rv" index={1}>
          <SectionTitle hint={t("hints.trend")}>{t("trend")}</SectionTitle>
          {trend && trend.filled > 1 ? (
            <>
              <NegativeSparkline
                trend={trend}
                percent={percent}
                labelOf={day}
                pointTitle={(p) =>
                  t("trendPoint", {
                    from: day(p.from),
                    to: day(p.to),
                    own: percent(p.own ?? 0),
                    n: p.reviews,
                  })
                }
              />
              <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold text-ink-soft">
                <span className="flex items-center gap-1.5">
                  <span aria-hidden className="h-0.5 w-4 rounded-full bg-brand" />
                  {t("trendUs")}
                </span>
                <span className="flex items-center gap-1.5">
                  <span aria-hidden className="h-0.5 w-4 rounded-full bg-ink-faint" />
                  {t("trendMarket")}
                </span>
                <span className="ml-auto text-ink-faint">
                  {t(`trendBucket.${trend.weeksPerBucket}`)}
                </span>
              </p>
            </>
          ) : (
            <p className="py-6 text-sm text-ink-soft">{t("trendEmpty")}</p>
          )}
        </Card>
      </div>

      <nav className="flex flex-wrap items-center gap-x-5 gap-y-2 px-1 text-sm font-bold text-brand">
        <Link href={`/cabinet/rating?aud=${audience}`} className="pr hover:underline">
          {data.rank
            ? t("footRank", { place: data.rank.place, total: data.rank.total })
            : t("rankLink")}
        </Link>
        <Link href={`/cabinet/analytics?aud=${audience}`} className="pr hover:underline">
          {t("analyticsLink")}
        </Link>
        <Link href={`/cabinet/achievements?aud=${audience}`} className="pr hover:underline">
          {t("footLevel", { name: t(`levels.${data.level.key}`), progress: percent(data.level.progress) })}
        </Link>
      </nav>
    </CabinetShell>
  );
}
