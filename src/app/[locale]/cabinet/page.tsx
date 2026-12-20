import { Suspense, type CSSProperties, type ReactElement, type ReactNode } from "react";
import { connection } from "next/server";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { StatusPill } from "@/components/cabinet/badges";
import { TrendBadge, type GoodWhen } from "@/components/cabinet/dashboard-cards";
import {
  BarRows,
  HeroStrip,
  NegativeSparkline,
  PointsDelta,
  ShareBar,
  SpikeRow,
  TopicGapRows,
} from "@/components/cabinet/overview-blocks";
import { CardsDashboard } from "@/components/cabinet/cards-dashboard";
import { LiveTimer } from "@/components/cabinet/live-timer";
import { AlertList, QuoteList } from "@/components/cabinet/market-blocks";
import { CabinetShell, CabinetSkeleton } from "@/components/cabinet/shell";
import { Card, Metric, SectionTitle } from "@/components/cabinet/ui";
import { Link } from "@/i18n/navigation";
import { formatDurationWith, HOUR_MS } from "@/lib/duration";
import { cardSystemOf } from "@/server/cabinet/cards";
import { getCompanyDashboard, type Metric as MetricValue } from "@/server/cabinet/dashboard";
import { defaultSegment, getMarketOverview, getMarketWide } from "@/server/cabinet/market";
import type { MarketAlert } from "@/server/cabinet/market-metrics";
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

  // О компании в сторах нет отзывов для сравнения — вместо пустых карточек
  // показываем рынок её сегмента: кто лидирует, о чём жалуются, куда идёт негатив.
  const wide = market ? null : await getMarketWide(member.companySlug, segment);

  const t = await getTranslations("cabinet.dash");
  const tm = await getTranslations("cabinet.market");
  const tq = await getTranslations("cabinet.queue");
  const tc = await getTranslations("cabinet.market.cat");
  const tu = await getTranslations("web.units");
  const format = await getFormatter();
  const ru = locale === "ru";

  const percent = (v: number) => format.number(v, { style: "percent", maximumFractionDigits: 0 });
  const points = (v: number) =>
    `${v > 0 ? "+" : "−"}${format.number(Math.abs(v), { style: "percent", maximumFractionDigits: 0 })}`;
  const day = (date: string) =>
    format.dateTime(new Date(`${date}T00:00:00Z`), {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });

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
        m.value === null ? t("noData") : percent(m.value)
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

  const written = format.dateTime(now, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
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

  const fullDay = (date: string) =>
    format.dateTime(new Date(`${date}T00:00:00Z`), {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  const spanOf = (from: string | null, to: string | null) =>
    from && to ? `${fullDay(from)} — ${fullDay(to)}` : "";
  const rating = (v: number) =>
    t("store.ratingValue", {
      value: format.number(v, {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      }),
    });

  // Своих отзывов на fikrhaq мало — плитки считаем по отзывам из сторов.
  const store = thin && market ? market.store : null;
  const pain = market?.gaps.find((g) => g.gap !== null && g.gap > 0) ?? null;
  const storeTiles: ReactNode[] = [];
  if (store) {
    storeTiles.push(
      <Metric
        key="reviews"
        label={t("store.reviews")}
        hint={t("store.hints.reviews")}
        value={format.number(store.reviews)}
        note={t("store.reviewsNote", { voice: percent(store.voice) })}
      />,
    );
    if (store.rating !== null) {
      storeTiles.push(
        <Metric
          key="rating"
          label={t("store.rating")}
          hint={t("store.hints.rating")}
          value={rating(store.rating)}
          danger={store.marketRating !== null && store.rating < store.marketRating - 0.2}
          note={
            store.marketRating === null
              ? undefined
              : t("store.ratingNote", { market: rating(store.marketRating) })
          }
        />,
      );
    }
    if (store.answered !== null) {
      storeTiles.push(
        <Metric
          key="answered"
          label={t("store.answered")}
          hint={t("store.hints.answered")}
          value={percent(store.answered)}
          note={
            store.marketAnswered === null
              ? undefined
              : t("store.answeredNote", {
                  market: percent(store.marketAnswered),
                })
          }
        />,
      );
    }
    if (pain && pain.market !== null) {
      storeTiles.push(
        <Metric
          key="pain"
          label={t("store.pain")}
          hint={t("store.hints.pain")}
          value={<span className="text-[22px] leading-tight">{tc(pain.category)}</span>}
          note={t("store.painNote", {
            own: percent(pain.own),
            market: percent(pain.market),
          })}
        />,
      );
    }
    // Сначала то, что отвечает «как мы выглядим»: оценка и главная боль.
    const order = ["rating", "pain", "answered", "reviews"];
    storeTiles.sort(
      (a, b) => order.indexOf(String((a as ReactElement).key)) - order.indexOf(String((b as ReactElement).key)),
    );
  } else if (thin && wide) {
    storeTiles.push(
      <Metric
        key="reviews"
        label={t("wide.reviews")}
        hint={t("wide.hints.reviews")}
        value={format.number(wide.reviews)}
        note={t("wide.reviewsNote", { companies: wide.companies })}
      />,
      <Metric
        key="negative"
        label={t("wide.negative")}
        hint={t("wide.hints.negative")}
        value={percent(wide.negative)}
        note={wide.topics[0] ? t("wide.negativeNote", { topic: tc(wide.topics[0].category) }) : undefined}
      />,
    );
    if (wide.leaders[0]) {
      storeTiles.push(
        <Metric
          key="leader"
          label={t("wide.leader")}
          hint={t("wide.hints.leader")}
          value={<span className="text-[22px] leading-tight">{wide.leaders[0].bankName}</span>}
          note={t("wide.leaderNote", {
            rating: rating(wide.leaders[0].rating),
            negative: percent(wide.leaders[0].negative),
          })}
        />,
      );
    }
  }
  // Открытые отзывы — живая работа: плитку показываем, пока она не пустая или
  // пока остальные плитки свои, а не из сторов.
  const openTile = !thin || data.open.total > 0 || !storeTiles.length;
  const tiles = thin && storeTiles.length ? storeTiles.slice(0, openTile ? 3 : 4) : null;
  const tileCount = tiles ? tiles.length + (openTile ? 1 : 0) : 4;
  const kpiCols =
    ["", "", "xl:grid-cols-2", "xl:grid-cols-3", "xl:grid-cols-4"][tileCount] ?? "xl:grid-cols-4";

  // Своих всплесков нет — недели, где негатив в сторах выбился из обычного.
  const storeAlerts = extra.spikes.length ? [] : (market?.alerts ?? []);
  const storeQuotes = market?.quotes ?? wide?.quotes ?? [];
  const alertTitle = (alert: MarketAlert) =>
    alert.kind === "negative_spike"
      ? tm("alertSpike", { value: percent(alert.value) })
      : tm("alertWave", { n: alert.value });
  const alertDetail = (alert: MarketAlert) =>
    alert.kind === "negative_spike"
      ? [
          tm("alertUsual", { value: percent(alert.usual) }),
          alert.topCategory ? tc(alert.topCategory) : null,
          alert.version ? tm("alertVersion", { version: alert.version }) : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : tm("alertWaveHint", { n: Math.round(alert.usual) });

  const showQueue = urgent.length > 0 || !thin;
  const showQuotes = !showQueue && storeQuotes.length > 0;
  const showSpikes = extra.spikes.length > 0 || storeAlerts.length > 0;
  const showGaps = gaps.length > 0 && Boolean(market);
  const showTrend = Boolean(trend && trend.filled > 1);
  const showWideTrend = Boolean(wide && wide.trend.filled > 1);

  return (
    <CabinetShell member={member} active="dashboard" title={t("title")} subtitle={date} audience={audience}>
      {market ? (
        <HeroStrip
          place={market.plaque.ratingPlace}
          total={t("hero.of", { banks: market.plaque.banks })}
          placeLabel={t(`hero.place.${market.plaque.segment}`)}
          negative={percent(market.plaque.negative)}
          negativeLabel={t("hero.negative")}
          marketLabel={t("hero.market", {
            market: percent(market.plaque.marketNegative),
          })}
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
                  : t("hero.delta", {
                      delta: points(market.plaque.negative - market.prevNegative),
                    })
              }
              empty={t("hero.noPrev")}
            />
          }
        />
      ) : null}

      {tiles ? (
        <div data-tour="kpi" className={`grid gap-4 sm:grid-cols-2 ${kpiCols}`}>
          {openTile ? (
            <Metric
              accent
              label={t("open")}
              index={0}
              danger={queue.burning.length > 0}
              value={format.number(data.open.total)}
              note={t("openBurning", {
                burning: queue.burning.length,
                days: OLD_CASE_DAYS,
                n: data.open.old,
              })}
              href={
                <Link
                  href={`/cabinet/queue?aud=${audience}`}
                  className="pr mt-1 text-sm font-semibold text-accent hover:underline"
                >
                  {t("needsAnswerLink")}
                </Link>
              }
              delta={
                data.open.newThisWeek > 0 ? (
                  <span className="rounded-full bg-surface-soft px-2 py-1 text-xs font-semibold tabular-nums text-ink-soft">
                    +{data.open.newThisWeek}
                  </span>
                ) : null
              }
            />
          ) : null}
          {tiles}
        </div>
      ) : (
        <div data-tour="kpi" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Metric
            accent
            label={t("open")}
            index={0}
            danger={queue.burning.length > 0}
            value={format.number(data.open.total)}
            note={t("openBurning", {
              burning: queue.burning.length,
              days: OLD_CASE_DAYS,
              n: data.open.old,
            })}
            href={
              <Link
                href={`/cabinet/queue?aud=${audience}`}
                className="pr mt-1 text-sm font-semibold text-accent hover:underline"
              >
                {t("needsAnswerLink")}
              </Link>
            }
            delta={
              data.open.newThisWeek > 0 ? (
                <span className="rounded-full bg-surface-soft px-2 py-1 text-xs font-semibold tabular-nums text-ink-soft">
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
          {shareCard(
            t("substantive"),
            t("hints.substantive"),
            { value: replies.share, trend: replies.trend },
            2,
            "up",
            {
              note:
                replies.checked > 0
                  ? t("substantiveNote", {
                      formal: replies.formal + replies.dataRequest,
                      checked: replies.checked,
                    })
                  : t("substantiveEmpty"),
              bar: (
                <ShareBar
                  title={t("substantiveNote", {
                    formal: replies.formal + replies.dataRequest,
                    checked: replies.checked,
                  })}
                  parts={[
                    {
                      key: "substantive",
                      value: replies.substantive,
                      color: "var(--ok)",
                    },
                    {
                      key: "clarification",
                      value: replies.clarification,
                      color: "var(--ink-faint)",
                    },
                    {
                      key: "formal",
                      value: replies.formal,
                      color: "var(--warn)",
                    },
                    {
                      key: "data_request",
                      value: replies.dataRequest,
                      color: "var(--danger)",
                    },
                  ]}
                />
              ),
            },
          )}
          {shareCard(
            t("keptWord"),
            t("hints.keptWord"),
            { value: promises.share, trend: promises.trend },
            3,
            "up",
            {
              note:
                promises.promised > 0
                  ? t("keptNote", {
                      overdue: promises.overdue,
                      promised: promises.promised,
                    })
                  : t("keptEmpty"),
            },
          )}
        </div>
      )}

      {store ? (
        <p className="-mt-1 text-sm text-ink-soft">
          {t("store.note", {
            n: format.number(store.reviews),
            period: spanOf(store.dateFrom, store.dateTo),
          })}
        </p>
      ) : thin && wide ? (
        <p className="-mt-1 text-sm text-ink-soft">
          {t("wide.note", {
            segment: tm(`segments.${wide.segment}`),
            n: format.number(wide.reviews),
            companies: wide.companies,
            period: spanOf(wide.dateFrom, wide.dateTo),
          })}
        </p>
      ) : thin ? (
        <p className="-mt-1 text-sm text-ink-soft">{t("lowData", { n: thin.cases })}</p>
      ) : null}

      {showQueue || showQuotes || showSpikes ? (
        <div
          className={`grid items-start gap-4 ${
            (showQueue || showQuotes) && showSpikes ? "lg:grid-cols-[1.6fr_1fr]" : ""
          }`}
        >
          {showQueue ? (
            <Card className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <SectionTitle>{t("needsAnswer")}</SectionTitle>
                <Link
                  href={`/cabinet/queue?aud=${audience}`}
                  className="pr flex h-11 items-center rounded-[10px] border border-line-strong bg-surface px-4 text-sm font-semibold text-foreground"
                >
                  {t("needsAnswerLink")}
                </Link>
              </div>

              {since ? (
                <dl className="grid grid-cols-2 gap-2 rounded-[10px] bg-surface-soft px-3 py-2.5 sm:grid-cols-4">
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
                        className={`text-lg font-semibold tabular-nums ${
                          n ? (key === "burning" || key === "alerts" ? "text-danger" : "") : "text-ink-faint"
                        }`}
                      >
                        {format.number(n)}
                      </dd>
                      <dt className="min-w-0 text-[11px] font-semibold leading-tight text-ink-soft">
                        {t(`sinceVisit.${key}`)}
                      </dt>
                    </div>
                  ))}
                </dl>
              ) : null}

              {urgent.length ? (
                <ul className="-mx-2 flex flex-col">
                  {urgent.slice(0, URGENT_SHOWN).map((c, i) => (
                    <li key={c.id} className="rz" style={{ "--i": i } as CSSProperties}>
                      <Link
                        href={`/cabinet/c/${c.number}`}
                        className="flex flex-col gap-1.5 rounded-[10px] px-2 py-2.5 transition-colors hover:bg-surface-soft sm:flex-row sm:items-start sm:gap-3"
                      >
                        <span className="shrink-0 pt-0.5 text-sm tabular-nums text-ink-soft">
                          #{c.number}
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col gap-1">
                          <span className="flex flex-wrap items-center gap-2 text-sm">
                            <span className="font-semibold">
                              {(ru ? c.topicRu : c.topicUz) ?? tq("noTopic")}
                            </span>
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
          ) : showQuotes ? (
            <Card className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <SectionTitle hint={t("store.hints.quotes")}>{t("store.quotes")}</SectionTitle>
                <Link
                  href={`/cabinet/market?aud=${audience}&seg=${segment}`}
                  className="pr text-sm font-semibold text-accent hover:underline"
                >
                  {t("gapsLink")}
                </Link>
              </div>
              <QuoteList quotes={storeQuotes} empty="" openLabel={tm("openInStore")} dateOf={fullDay} />
            </Card>
          ) : null}
          {showSpikes ? (
            <Card className="flex flex-col gap-3" index={1}>
              <SectionTitle hint={t("hints.spikes")}>{t("spikes")}</SectionTitle>
              {extra.spikes.length ? null : (
                <p className="-mt-1 text-xs text-ink-faint">{t("store.alertsNote")}</p>
              )}
              {extra.spikes.length ? (
                <ul className="-mx-2 flex flex-col">
                  {extra.spikes.map((spike, i) => (
                    <li key={spike.id} className="rz" style={{ "--i": i } as CSSProperties}>
                      <SpikeRow
                        topic={(ru ? spike.topicRu : spike.topicUz) ?? tq("noTopic")}
                        when={format.relativeTime(spike.startedAt, now)}
                        counts={t("spikeCounts", {
                          n: spike.complaints,
                          meToo: spike.meToo,
                        })}
                        live={spike.endedAt === null}
                        liveLabel={t("spikeLive")}
                        href={`/cabinet/queue?aud=${audience}${spike.topicSlug ? `&topic=${spike.topicSlug}` : ""}`}
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <AlertList
                  alerts={storeAlerts}
                  titleOf={alertTitle}
                  detailOf={alertDetail}
                  dateOf={day}
                  empty=""
                />
              )}
            </Card>
          ) : null}
        </div>
      ) : null}

      {showGaps || showTrend ? (
        <div className={`grid items-start gap-4 ${showGaps && showTrend ? "lg:grid-cols-[1.3fr_1fr]" : ""}`}>
          {showGaps ? (
            <Card className="flex flex-col gap-3" reveal="rv">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <SectionTitle hint={t("hints.gaps")}>{t("gaps")}</SectionTitle>
                <Link
                  href={`/cabinet/market?aud=${audience}&seg=${segment}`}
                  className="pr text-sm font-semibold text-accent hover:underline"
                >
                  {t("gapsLink")}
                </Link>
              </div>
              {market ? (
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
              ) : null}
            </Card>
          ) : null}
          {showTrend ? (
            <Card className="flex flex-col gap-3" reveal="rv" index={1}>
              <SectionTitle hint={t("hints.trend")}>{t("trend")}</SectionTitle>
              {trend ? (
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
                      <span aria-hidden className="h-0.5 w-4 rounded-full bg-foreground" />
                      {t("trendUs")}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span aria-hidden className="h-0.5 w-4 rounded-full bg-ink-faint" />
                      {t("trendMarket")}
                    </span>
                    <span className="ml-auto text-ink-faint">{t(`trendBucket.${trend.weeksPerBucket}`)}</span>
                  </p>
                </>
              ) : null}
            </Card>
          ) : null}
        </div>
      ) : null}

      {wide ? (
        <div className={`grid items-start gap-4 lg:grid-cols-2 ${showWideTrend ? "xl:grid-cols-3" : ""}`}>
          <Card className="flex flex-col gap-3" reveal="rv">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <SectionTitle hint={t("wide.hints.leaders")}>{t("wide.leaders")}</SectionTitle>
              <Link
                href={`/cabinet/market?aud=${audience}&seg=${wide.segment}&period=${wide.period}`}
                className="pr text-sm font-semibold text-accent hover:underline"
              >
                {t("market.more")}
              </Link>
            </div>
            <BarRows
              rows={wide.leaders.map((l) => ({
                key: l.bankName,
                label: l.bankName,
                value: rating(l.rating),
                share: l.rating / 5,
                note: t("wide.leaderRow", {
                  negative: percent(l.negative),
                  n: format.number(l.reviews),
                }),
              }))}
            />
          </Card>
          <Card className="flex flex-col gap-3" reveal="rv" index={1}>
            <SectionTitle hint={t("wide.hints.topics")}>{t("wide.topics")}</SectionTitle>
            <BarRows
              rows={wide.topics.map((topic) => ({
                key: topic.category,
                label: tc(topic.category),
                value: percent(topic.share),
                share: topic.share,
                note: t("gapsCount", { n: topic.count }),
                href: `/cabinet/market?aud=${audience}&seg=${wide.segment}&period=${wide.period}`,
              }))}
            />
          </Card>
          {showWideTrend ? (
            <Card className="flex flex-col gap-3" reveal="rv" index={2}>
              <SectionTitle hint={t("wide.hints.trend")}>{t("wide.trend")}</SectionTitle>
              <NegativeSparkline
                trend={wide.trend}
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
              <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-soft">
                <span aria-hidden className="h-0.5 w-4 rounded-full bg-foreground" />
                {t("wide.trendLine")}
                <span className="ml-auto text-ink-faint">
                  {t(`trendBucket.${wide.trend.weeksPerBucket}`)}
                </span>
              </p>
            </Card>
          ) : null}
        </div>
      ) : null}

      <nav className="flex flex-wrap items-center gap-x-5 gap-y-2 px-1 text-sm font-semibold text-accent">
        <Link href={`/cabinet/rating?aud=${audience}`} className="pr hover:underline">
          {data.rank
            ? t("footRank", { place: data.rank.place, total: data.rank.total })
            : t("rankLink")}
        </Link>
        <Link href={`/cabinet/analytics?aud=${audience}`} className="pr hover:underline">
          {t("analyticsLink")}
        </Link>
        <Link href={`/cabinet/achievements?aud=${audience}`} className="pr hover:underline">
          {t("footLevel", {
            name: t(`levels.${data.level.key}`),
            progress: percent(data.level.progress),
          })}
        </Link>
      </nav>
    </CabinetShell>
  );
}
