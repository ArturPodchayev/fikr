import { Suspense, type CSSProperties, type ReactNode } from "react";
import { connection } from "next/server";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { RiskBadges, StatusPill } from "@/components/cabinet/badges";
import { TrendBadge, type GoodWhen } from "@/components/cabinet/dashboard-cards";
import {
  HeatGrid,
  HeroStrip,
  PointsDelta,
  ShareBar,
  SpikeRow,
  WeeklyBars,
} from "@/components/cabinet/overview-blocks";
import { CardsDashboard } from "@/components/cabinet/cards-dashboard";
import { NewsroomDashboard } from "@/components/cabinet/newsroom-dashboard";
import { LiveTimer } from "@/components/cabinet/live-timer";
import { AlertList, QuoteList } from "@/components/cabinet/market-blocks";
import { CabinetShell, CabinetSkeleton } from "@/components/cabinet/shell";
import { Card, Metric, SectionTitle } from "@/components/cabinet/ui";
import { Link } from "@/i18n/navigation";
import { formatDurationWith, HOUR_MS } from "@/lib/duration";
import { mediaCompanySlugs } from "@/server/admin/access";
import type { CabinetMember } from "@/server/cabinet/auth";
import { cardSystemOf } from "@/server/cabinet/cards";
import { getCompanyDashboard, type Metric as MetricValue } from "@/server/cabinet/dashboard";
import { defaultSegment, getMarketOverview, getMarketWide } from "@/server/cabinet/market";
import type { MarketAlert, MarketCategory } from "@/server/cabinet/market-metrics";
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
const QUEUE_SHOWN = 5;
/** Сколько недельных столбиков рисуем. */
const BARS_SHOWN = 10;
/** Сколько тем в теплокарте. */
const HEAT_ROWS_SHOWN = 5;

/**
 * Обзор — как макет кабинета на лендинге: четыре показателя с подписью против
 * рынка, доля негатива по неделям «вы / рынок», теплокарта «темы × банки» и
 * очередь с таймерами. Все цифры — через срез «Физлица / Бизнес / Все».
 *
 * Пока своих отзывов на fikrhaq меньше пяти, показатели считаются по отзывам в
 * сторах и 2ГИС с честной подписью. О компании в сторах ничего нет — обзор
 * показывает рынок её сегмента. Пустых карточек «мало данных» нет: блок без
 * данных не рисуется.
 */
/** publicMember — открытый кабинет без входа (/open/<slug>), см. open/[slug]/page.tsx. */
export async function Dashboard({ params, searchParams, publicMember }: Props & { publicMember?: CabinetMember }) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await connection();
  const member = publicMember ?? (await requireMember(locale));
  const query = await searchParams;
  const audience = audienceFromQuery(query.aud, member.defaultAudience);

  // Платёжной системе дашборд компании не про что: своих отзывов у неё нет,
  // есть упоминания её карт в отзывах о чужих приложениях.
  const system = cardSystemOf(member.companySlug);
  if (system) return <CardsDashboard member={member} system={system} />;
  // Редакции (kun.uz) своих отзывов не про что: её обзор — весь рынок.
  if (mediaCompanySlugs().includes(member.companySlug)) {
    return <NewsroomDashboard member={member} query={query} locale={locale} />;
  }

  const now = new Date();
  // Сегмент рынка — по срезу кабинета, а в режиме «Все» по тому, где у банка
  // больше данных: его и откроет «Подробнее».
  // Платёжки и связь (Click, Payme, Beeline) лежат в своих сегментах: срез
  // «Физлица / Бизнес» их отзывов не видит, поэтому сегмент — их собственный.
  const ownSegment = await defaultSegment(member.companySlug);
  const segment =
    ownSegment === "payments" || ownSegment === "telecom"
      ? ownSegment
      : (segmentForAudience(audience) ?? ownSegment);
  const [data, market, extra, queue, nowIso, since] = await Promise.all([
    getCompanyDashboard(member.companyId, member.categoryId, now, audience),
    getMarketOverview(member.companySlug, segment),
    getOverview(member.companyId, now, audience),
    getQueue(member.companyId, { page: 1, audience }),
    requestNow(),
    publicMember ? Promise.resolve(null) : visit(member.id, member.companyId, audience),
  ]);
  // О компании в сторах нет отзывов для сравнения — показываем рынок её сегмента.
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
  const pp = (v: number) => format.number(Math.abs(v) * 100, { maximumFractionDigits: 0 });
  const day = (date: string) =>
    format.dateTime(new Date(`${date}T00:00:00Z`), { day: "numeric", month: "short", timeZone: "UTC" });
  const fullDay = (date: string) =>
    format.dateTime(new Date(`${date}T00:00:00Z`), {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  const spanOf = (from: string | null, to: string | null) => (from && to ? `${fullDay(from)} — ${fullDay(to)}` : "");
  const rating = (v: number) =>
    t("store.ratingValue", { value: format.number(v, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) });

  const written = format.dateTime(now, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const date = written.charAt(0).toUpperCase() + written.slice(1);
  // Своих отзывов на fikrhaq мало: показатели fikrhaq «мало данных» не рисуем.
  const thin = data.firstResponse.value === null ? data.firstResponse : null;

  // --- Очередь: горящие и рисковые сверху, без повторов; дальше свежие. -----
  const seen = new Set<string>();
  const queueRows = [...queue.burning, ...queue.highRisk, ...queue.items]
    .filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)))
    .slice(0, QUEUE_SHOWN);

  // --- Показатели ------------------------------------------------------------
  const replies = extra.replies;
  const promises = extra.promises;
  const shareCard = (
    key: string,
    label: string,
    hint: string,
    m: MetricValue | { value: number | null; trend: MetricValue["trend"] },
    goodWhen: GoodWhen,
    extras: { note?: string; bar?: ReactNode } = {},
  ) => (
    <Metric
      key={key}
      label={label}
      hint={hint}
      dim={m.value === null}
      value={m.value === null ? t("noData") : percent(m.value)}
      bar={extras.bar}
      note={extras.note}
      delta={
        m.value === null ? null : (
          <TrendBadge trend={m.trend} goodWhen={goodWhen} text={m.trend ? points(m.trend.delta) : ""} />
        )
      }
    />
  );

  const openTile = (
    <Metric
      key="open"
      accent
      label={t("open")}
      danger={queue.burning.length > 0}
      value={format.number(data.open.total)}
      note={
        queue.burning.length
          ? t("openBurningShort", { n: queue.burning.length })
          : t("openOld", { days: OLD_CASE_DAYS, n: data.open.old })
      }
      delta={
        data.open.newThisWeek > 0 ? (
          <span className="rounded-full bg-surface-soft px-2 py-1 text-xs font-semibold tabular-nums text-ink-soft">
            +{data.open.newThisWeek}
          </span>
        ) : null
      }
    />
  );

  const tiles: ReactNode[] = [];
  let kpiNote: string | null = null;
  if (!thin) {
    tiles.push(
      openTile,
      <Metric
        key="first"
        label={t("firstResponse")}
        hint={t("hints.firstResponse")}
        value={formatDurationWith(tu, (data.firstResponse.value ?? 0) * HOUR_MS)}
        delta={
          <TrendBadge
            trend={data.firstResponse.trend}
            goodWhen="down"
            text={data.firstResponse.trend ? points(data.firstResponse.trend.delta) : ""}
          />
        }
      />,
      shareCard("substantive", t("substantive"), t("hints.substantive"), { value: replies.share, trend: replies.trend }, "up", {
        note:
          replies.checked > 0
            ? t("substantiveNote", { formal: replies.formal + replies.dataRequest, checked: replies.checked })
            : t("substantiveEmpty"),
        bar: (
          <ShareBar
            title={t("substantiveNote", { formal: replies.formal + replies.dataRequest, checked: replies.checked })}
            parts={[
              { key: "substantive", value: replies.substantive, color: "var(--ok)" },
              { key: "clarification", value: replies.clarification, color: "var(--ink-faint)" },
              { key: "formal", value: replies.formal, color: "var(--warn)" },
              { key: "data_request", value: replies.dataRequest, color: "var(--danger)" },
            ]}
          />
        ),
      }),
      shareCard("kept", t("keptWord"), t("hints.keptWord"), { value: promises.share, trend: promises.trend }, "up", {
        note:
          promises.promised > 0
            ? t("keptNote", { overdue: promises.overdue, promised: promises.promised })
            : t("keptEmpty"),
      }),
    );
  } else if (market) {
    const store = market.store;
    if (data.open.total > 0) tiles.push(openTile);
    if (store.rating !== null) {
      const diff = store.marketRating === null ? null : store.rating - store.marketRating;
      tiles.push(
        <Metric
          key="rating"
          label={t("store.rating")}
          hint={t("store.hints.rating")}
          value={rating(store.rating)}
          note={
            diff === null
              ? undefined
              : t(diff >= 0 ? "store.ratingAbove" : "store.ratingBelow", { market: rating(store.marketRating ?? 0) })
          }
          noteTone={diff === null ? undefined : diff >= 0 ? "ok" : "danger"}
        />,
      );
    }
    const neg = market.plaque.negative - market.plaque.marketNegative;
    tiles.push(
      <Metric
        key="negative"
        label={t("hero.negative")}
        hint={t("store.hints.negative")}
        value={percent(market.plaque.negative)}
        note={t(neg <= 0 ? "store.negativeBelow" : "store.negativeAbove", { pp: pp(neg) })}
        noteTone={neg <= 0 ? "ok" : "danger"}
      />,
      <Metric
        key="place"
        label={t("store.place")}
        hint={t("store.hints.place")}
        value={`#${market.plaque.ratingPlace}`}
        note={t("store.placeNote", { banks: market.plaque.banks })}
        noteTone={market.plaque.ratingPlace <= Math.ceil(market.plaque.banks / 3) ? "ok" : "neutral"}
      />,
    );
    if (store.answered !== null) {
      tiles.push(
        <Metric
          key="answered"
          label={t("store.answered")}
          hint={t("store.hints.answered")}
          value={percent(store.answered)}
          note={
            store.marketAnswered === null
              ? undefined
              : t("store.answeredNote", { market: percent(store.marketAnswered) })
          }
          noteTone={
            store.marketAnswered === null ? undefined : store.answered >= store.marketAnswered ? "ok" : "danger"
          }
        />,
      );
    }
    kpiNote = t("store.note", {
      n: format.number(store.reviews),
      period: spanOf(store.dateFrom, store.dateTo),
    });
  } else if (wide) {
    if (data.open.total > 0) tiles.push(openTile);
    tiles.push(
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
      tiles.push(
        <Metric
          key="leader"
          label={t("wide.leader")}
          hint={t("wide.hints.leader")}
          value={<span className="text-[24px] leading-tight">{wide.leaders[0].bankName}</span>}
          note={t("wide.leaderNote", {
            rating: rating(wide.leaders[0].rating),
            negative: percent(wide.leaders[0].negative),
          })}
          noteTone="ok"
        />,
      );
    }
    if (wide.topics[0]) {
      tiles.push(
        <Metric
          key="topic"
          label={t("wide.topPain")}
          hint={t("wide.hints.topics")}
          value={<span className="text-[24px] leading-tight">{tc(wide.topics[0].category)}</span>}
          note={t("wide.topPainNote", { share: percent(wide.topics[0].share) })}
          noteTone="danger"
        />,
      );
    }
    kpiNote = t("wide.note", {
      segment: tm(`segments.${wide.segment}`),
      n: format.number(wide.reviews),
      companies: wide.companies,
      period: spanOf(wide.dateFrom, wide.dateTo),
    });
  } else {
    tiles.push(openTile);
  }
  const shownTiles = tiles.slice(0, 4);
  const kpiCols = ["", "", "xl:grid-cols-2", "xl:grid-cols-3", "xl:grid-cols-4"][shownTiles.length] ?? "";

  // --- Доля негатива по неделям -----------------------------------------------
  const trend = market?.trend ?? wide?.trend ?? null;
  const bars = trend ? trend.points.filter((p) => p.own !== null || p.market !== null).slice(-BARS_SHOWN) : [];
  const showBars = bars.filter((p) => p.own !== null).length > 1;

  // --- Теплокарта «темы × банки» ----------------------------------------------
  const heatSource = market ?? wide;
  const heatRows = (heatSource?.heat ?? []).slice(0, HEAT_ROWS_SHOWN).map((row) => ({
    category: row.category,
    label: tc(row.category),
    cells: row.cells,
  }));
  const heatSegment = market?.plaque.segment ?? wide?.segment ?? segment;
  const heatPeriod = market?.plaque.period ?? wide?.period;
  const marketHref = `/cabinet/market?aud=${audience}&seg=${heatSegment}${heatPeriod ? `&period=${heatPeriod}` : ""}`;
  const showHeat = heatRows.length > 0 && (heatSource?.banks.length ?? 0) > 1;

  // --- Всплески: свои, иначе недели, где негатив в сторах выбился из обычного.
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
  const showSpikes = extra.spikes.length > 0 || storeAlerts.length > 0;
  const showQuotes = storeQuotes.length > 0;
  const showQueue = queueRows.length > 0 || !thin;

  const panelHead = (title: ReactNode, aside: ReactNode) => (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      {title}
      <span className="text-sm text-ink-faint">{aside}</span>
    </div>
  );

  return (
    <CabinetShell member={member} active="dashboard" title={t("title")} subtitle={date} audience={audience}>
      {market && !thin ? (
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
          href={marketHref}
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

      <div data-tour="kpi" className={`grid grid-cols-2 gap-3 sm:gap-4 ${kpiCols}`}>
        {shownTiles}
      </div>
      {kpiNote ? (
        <p className="-mt-1 text-sm text-ink-soft">{kpiNote}</p>
      ) : thin ? (
        <p className="-mt-1 text-sm text-ink-soft">{t("lowData", { n: thin.cases })}</p>
      ) : null}

      {showBars || showHeat ? (
        <div className={`grid items-stretch gap-4 ${showBars && showHeat ? "lg:grid-cols-2" : ""}`}>
          {showBars && trend ? (
            <Card className="flex flex-col gap-4" reveal="rv">
              {panelHead(
                <SectionTitle hint={t(wide ? "wide.hints.trend" : "hints.trend")}>{t("weeklyTitle")}</SectionTitle>,
                wide ? t("wide.trendLine") : t("weeklyAside"),
              )}
              <WeeklyBars
                points={bars}
                labelOf={day}
                ownLabel={wide ? null : t("trendUs")}
                marketLabel={wide ? t("wide.trendLine") : t("trendMarket")}
                bucketLabel={t(`trendBucket.${trend.weeksPerBucket}`)}
                titleOf={(p) =>
                  t("weeklyPoint", {
                    from: day(p.from),
                    to: day(p.to),
                    own: p.own === null ? "—" : percent(p.own),
                    market: p.market === null ? "—" : percent(p.market),
                  })
                }
              />
            </Card>
          ) : null}
          {showHeat && heatSource ? (
            <Card className="flex flex-col gap-4" reveal="rv" index={1}>
              {panelHead(
                <SectionTitle hint={t("hints.heat")}>{t(market ? "heatTitle" : "wide.heatTitle")}</SectionTitle>,
                <Link href={marketHref} className="pr font-semibold text-accent hover:underline">
                  {t("gapsLink")}
                </Link>,
              )}
              <HeatGrid
                banks={heatSource.banks}
                you={market ? market.plaque.bankName : null}
                youLabel={t("heatYou")}
                rows={heatRows}
                titleOf={(bank, label, share, count) => t("heatCell", { bank, topic: label, share: percent(share), n: count })}
                hrefOf={(bank, category) => `${marketHref}&cell=${encodeURIComponent(`${bank}|${category as MarketCategory}`)}`}
              />
              <p className="mt-auto text-xs text-ink-faint">{t("heatLegend")}</p>
            </Card>
          ) : null}
        </div>
      ) : null}

      {showQueue ? (
        <Card className="flex flex-col gap-2" reveal="rv">
          {panelHead(
            <SectionTitle>{t("queueTitle")}</SectionTitle>,
            <Link href={`/cabinet/queue?aud=${audience}`} className="pr font-semibold text-accent hover:underline">
              {t("needsAnswerLink")}
            </Link>,
          )}
          {since && (since.created || since.unanswered || since.burning || since.alerts) ? (
            <dl className="my-1 grid grid-cols-2 gap-2 rounded-[10px] bg-surface-soft px-3 py-2.5 sm:grid-cols-4">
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
          {queueRows.length ? (
            <ul className="flex flex-col divide-y divide-line">
              {queueRows.map((c, i) => (
                <li key={c.id} className="rz" style={{ "--i": i } as CSSProperties}>
                  <Link
                    href={`/cabinet/c/${c.number}`}
                    className="-mx-2 grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5 rounded-[10px] px-2 py-3 transition-colors hover:bg-surface-soft md:grid-cols-[minmax(0,1fr)_minmax(0,12rem)_auto_9.5rem]"
                  >
                    <span className="col-span-2 min-w-0 md:col-span-1">
                      <span className="block truncate text-[15px] font-medium">{c.title ?? c.excerpt}</span>
                      <span className="block truncate text-xs text-ink-faint">
                        #{c.number} · {(ru ? c.topicRu : c.topicUz) ?? tq("noTopic")}
                      </span>
                    </span>
                    <span className="min-w-0">
                      <RiskBadges complaint={c} />
                    </span>
                    <span className="justify-self-start md:justify-self-auto">
                      <StatusPill status={c.status} />
                    </span>
                    <span className="justify-self-end">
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
      ) : null}

      {showQuotes || showSpikes ? (
        <div className={`grid items-start gap-4 ${showQuotes && showSpikes ? "lg:grid-cols-[1.6fr_1fr]" : ""}`}>
          {showQuotes ? (
            <Card className="flex flex-col gap-3" reveal="rv">
              {panelHead(
                <SectionTitle hint={t("store.hints.quotes")}>{t("store.quotes")}</SectionTitle>,
                <Link href={marketHref} className="pr font-semibold text-accent hover:underline">
                  {t("gapsLink")}
                </Link>,
              )}
              <QuoteList quotes={storeQuotes} empty="" openLabel={tm("openInStore")} dateOf={fullDay} />
            </Card>
          ) : null}
          {showSpikes ? (
            <Card className="flex flex-col gap-3" reveal="rv" index={1}>
              <SectionTitle hint={t("hints.spikes")}>{t("spikes")}</SectionTitle>
              {extra.spikes.length ? (
                <ul className="-mx-2 flex flex-col">
                  {extra.spikes.map((spike, i) => (
                    <li key={spike.id} className="rz" style={{ "--i": i } as CSSProperties}>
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
                <>
                  <p className="-mt-1 text-xs text-ink-faint">{t("store.alertsNote")}</p>
                  <AlertList alerts={storeAlerts} titleOf={alertTitle} detailOf={alertDetail} dateOf={day} empty="" />
                </>
              )}
            </Card>
          ) : null}
        </div>
      ) : null}

      <nav className="flex flex-wrap items-center gap-x-5 gap-y-2 px-1 text-sm font-semibold text-accent">
        <Link href={`/cabinet/rating?aud=${audience}`} className="pr hover:underline">
          {data.rank ? t("footRank", { place: data.rank.place, total: data.rank.total }) : t("rankLink")}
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
