import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import {
  AlertList,
  CardSystemList,
  FilterMenu,
  HeatMap,
  MarketTileCard,
  QuoteList,
} from "@/components/cabinet/market-blocks";
import { Link } from "@/i18n/navigation";
import { CabinetShell, CabinetSkeleton } from "@/components/cabinet/shell";
import {
  getCardMentions,
  getMarketQuotes,
  getMarketView,
  type MarketFilters,
  type MarketTile,
} from "@/server/cabinet/market";
import {
  DEFAULT_PERIOD,
  DIRECT_COMPARE_MAX,
  isCategory,
  MIN_WEEKS,
  SEGMENT_PERIODS,
  SEGMENTS,
  SOURCES,
  type CardSystem,
  type CardTheme,
  type MarketAlert,
  type MarketCategory,
  type Period,
  type Segment,
  type SourceKey,
} from "@/server/cabinet/market-metrics";
import { audienceFromQuery, segmentForAudience } from "@/server/ai/audience";
import { defaultSegment } from "@/server/cabinet/market";
import { requireMember, toLocale } from "../guard";

type Props = PageProps<"/[locale]/cabinet/market">;

export default function MarketPage(props: Props) {
  return (
    <Suspense fallback={<CabinetSkeleton />}>
      <Market {...props} />
    </Suspense>
  );
}

type Query = Record<string, string | string[] | undefined>;

function one(value: string | string[] | undefined): string | null {
  const first = Array.isArray(value) ? value[0] : value;
  return first ?? null;
}

function pick<T extends string>(value: string | string[] | undefined, allowed: readonly T[]): T | null {
  const first = one(value);
  return first && (allowed as readonly string[]).includes(first) ? (first as T) : null;
}

/** Выбранная ячейка карты приезжает как «Банк|тема». */
function parseCell(value: string | string[] | undefined) {
  const [bankName, category] = (one(value) ?? "").split("|");
  return bankName && category && isCategory(category) ? { bankName, category } : null;
}

/**
 * «Конкуренты»: агрегаты публичных отзывов. Это не отзывы fikrhaq — источник,
 * сегмент и период подписаны под блоком. Чужие тексты видны только здесь,
 * в кабинете, и только с маской ПДн.
 */
async function Market({ params, searchParams }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await connection();
  const member = await requireMember(locale);

  const query: Query = await searchParams;
  const audience = audienceFromQuery(query.aud, member.defaultAudience);
  // Срез кабинета главнее выпадашки: «Физлица» — это розница рынка, «Бизнес» —
  // корпоративный сегмент. В режиме «Все» сегмент выбирает сам человек.
  const ownSegment = await defaultSegment(member.companySlug);
  // Платёжки и связь живут в своём сегменте: срез «Физлица / Бизнес» их не видит.
  const audienceSegment =
    ownSegment === "payments" || ownSegment === "telecom" ? ownSegment : segmentForAudience(audience);
  const segment: Segment = audienceSegment ?? pick(query.seg, SEGMENTS) ?? ownSegment;
  const periods = SEGMENT_PERIODS[segment];
  const period: Period = pick(query.period, periods) ?? DEFAULT_PERIOD[segment];
  const source: SourceKey = pick(query.src, SOURCES) ?? "all";
  const hidden = (one(query.off) ?? "").split(",").filter(Boolean);
  const allRows = one(query.rows) === "all";
  const filters: MarketFilters = { segment, period, source, hidden };

  const view = await getMarketView(member.companySlug, filters);
  // Упоминания карт не зависят от сегмента и периода: у них своя выгрузка.
  const cards = await getCardMentions(member.companySlug);
  const { cell, quotes } = await getMarketQuotes(filters, view, parseCell(query.cell));

  const t = await getTranslations("cabinet.market");
  const tc = await getTranslations("cabinet.market.cat");
  const tsys = await getTranslations("cabinet.market.cardSystem");
  const tth = await getTranslations("cabinet.market.cardTheme");
  const format = await getFormatter();
  const percent = (v: number) => format.number(v, { style: "percent", maximumFractionDigits: 0 });
  const rating = (v: number) => format.number(v, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const day = (date: string) => format.dateTime(new Date(`${date}T00:00:00Z`), { day: "numeric", month: "short", timeZone: "UTC" });
  // Через точку в обоих языках: Intl для uz даёт 23/09/2026, а чипы периода
  // и вся остальная подпись написаны точками.
  const fullDay = (date: string) => date.split("-").reverse().join(".");
  // Недель истории в выборке: меньше восьми — алерты считать не из чего.
  const weeksOfData =
    view.dateFrom && view.dateTo
      ? Math.round((Date.parse(view.dateTo) - Date.parse(view.dateFrom)) / (7 * 86400 * 1000))
      : 0;
  // Охват подписываем по реальным датам отзывов, а не по границам фильтра.
  const span =
    view.dateFrom && view.dateTo
      ? `${fullDay(view.dateFrom)} — ${fullDay(view.dateTo)}`
      : t(`periodRange.${period}`);

  const href = (
    next: Partial<{ seg: Segment; period: Period; src: SourceKey; off: string[]; cell: string; rows: boolean }>,
  ) => {
    const seg = next.seg ?? segment;
    const params = new URLSearchParams({
      aud: audience,
      seg,
      period: next.seg ? DEFAULT_PERIOD[next.seg] : (next.period ?? period),
      src: next.src ?? source,
    });
    const off = next.off ?? hidden;
    if (off.length) params.set("off", off.join(","));
    const chosen = next.cell ?? (cell ? `${cell.bankName}|${cell.category}` : null);
    if (chosen) params.set("cell", chosen);
    if (next.rows ?? allRows) params.set("rows", "all");
    return `/cabinet/market?${params.toString()}`;
  };

  const toggle = (bank: string) =>
    href({ off: hidden.includes(bank) ? hidden.filter((b) => b !== bank) : [...hidden, bank] });

  const toggleAll = view.rivals.filter((r) => !r.hidden).length;
  const filters_ = (
    <div className="rz flex flex-wrap items-center gap-2">
      <span className="rounded-[10px] border border-line-strong bg-surface px-3.5 py-2 text-sm font-semibold text-foreground">
        {t("weAre", { company: view.bankName ?? member.companyName })}
      </span>
      <FilterMenu
        multiple
        label={t("filterRivals")}
        value={t("filterRivalsValue", { n: toggleAll, total: view.rivals.length })}
        options={view.rivals.map((rival) => ({
          key: rival.bankName,
          label: rival.bankName,
          href: toggle(rival.bankName),
          on: !rival.hidden,
        }))}
      />
      {audienceSegment ? null : (
        <FilterMenu
          label={t("filterSegment")}
          value={t(`segments.${segment}`)}
          options={SEGMENTS.map((value) => ({
            key: value,
            label: t(`segments.${value}`),
            href: href({ seg: value }),
            on: value === segment,
          }))}
        />
      )}
      <FilterMenu
        label={t("filterPeriod")}
        value={t(`periods.${period}`)}
        options={periods.map((value) => ({
          key: value,
          label: t(`periods.${value}`),
          href: href({ period: value }),
          on: value === period,
        }))}
      />
      <FilterMenu
        label={t("filterSource")}
        value={t(`sources.${source}`)}
        options={SOURCES.map((value) => ({
          key: value,
          label: t(`sources.${value}`),
          href: href({ src: value }),
          on: value === source,
        }))}
      />
    </div>
  );

  const cardsBlock = cards.mentions ? (
    <section className="rv flex flex-col gap-3 rounded-[12px] border border-line bg-surface p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-[-0.02em]">{t("block5")}</h2>
        <p className="text-xs text-ink-faint">{t("block5Hint")}</p>
      </div>
      <CardSystemList
        systems={cards.systems}
        nameOf={(system) => tsys(system as CardSystem)}
        themeOf={(theme) => tth(theme as CardTheme)}
        countLabel={(n) => t("cardCount", { n })}
        negativeLabel={(n) => t("cardNegative", { n })}
        themeLabel={(theme) => t("cardTopTheme", { theme })}
        marketLabel={(value) => t("cardMarket", { value })}
        shareOf={percent}
      />
      <QuoteList quotes={cards.quotes} empty={t("quotesEmpty")} openLabel={t("openInStore")} dateOf={day} />
      <p className="text-xs leading-relaxed text-ink-faint">
        {t("cardSource", {
          n: cards.mentions,
          period:
            cards.dateFrom && cards.dateTo ? `${fullDay(cards.dateFrom)} — ${fullDay(cards.dateTo)}` : "—",
        })}
      </p>
    </section>
  ) : null;

  // У соцсетей свой способ сбора и свой охват, поэтому подпись и методика
  // отдельные: подставлять их в текст про магазины приложений нельзя.
  const method = source === "threads" ? "threads" : segment;
  const source_ = (
    <section className="rv flex flex-col gap-2 rounded-[12px] bg-surface-soft p-5">
      <p className="text-xs leading-relaxed text-ink-soft">
        {t(`source.${method}`, { n: view.totalReviews, period: span })}
      </p>
      <details className="text-xs text-ink-soft">
        <summary className="pr cursor-pointer font-semibold text-accent">{t("methodTitle")}</summary>
        <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-4 leading-relaxed">
          {(["m1", "m2", "m3", "m4", "m5", "m6"] as const).map((key) => (
            <li key={key}>{t(`method.${method}.${key}`)}</li>
          ))}
        </ul>
      </details>
    </section>
  );

  /**
   * Что говорят в соцсетях. Считается всегда по Threads, независимо от чипа
   * площадки: плитка отвечает на свой вопрос, и исчезать при выборе магазина
   * ей незачем. Оценок в соцсети нет, поэтому главное число — посты.
   */
  const socialTile = view.social.posts ? (
    <MarketTileCard
      index={4}
      locale={locale}
      label={t("social")}
      value={format.number(view.social.posts)}
      count={view.social.posts}
      compare={t("socialHint", {
        value: percent(view.social.negatives / view.social.posts),
        questions: view.social.questions,
      })}
    />
  ) : null;

  if (!view.enough) {
    return (
      <CabinetShell member={member} active="market" title={t("title")} subtitle={t("subtitle")} audience={audience}>
        {filters_}
        <section className="rz flex flex-col gap-2 rounded-[12px] border border-line bg-surface p-6">
          <h2 className="text-lg font-semibold tracking-[-0.02em]">{t("noData")}</h2>
          <p className="text-sm leading-relaxed text-ink-soft">
            {view.found ? t("fewReviews", { n: view.reviews, min: view.min }) : t(`notInData.${segment}`)}
          </p>
        </section>
        {socialTile ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{socialTile}</div> : null}
        {cardsBlock}
        {source_}
      </CabinetShell>
    );
  }

  /** Строка сравнения под плиткой: медиана или прямое сравнение, если соседей ≤2. */
  const compare = (tile: MarketTile, show: (v: number) => string, lowerIsBetter = false): ReactNode => {
    if (tile.own === null) return t("noCompare");
    if (!tile.rivals.length) return t(view.rivals.length ? "alone" : "onlyUs");
    if (tile.rivals.length <= 2) {
      if (tile.rivals.length === 1) {
        const rival = tile.rivals[0];
        // Разница, которой не видно в округлении, — это не «лучше» и не «хуже».
        if (show(tile.own) === show(rival.value)) {
          return t("sameAs", { bank: rival.bankName, value: show(rival.value) });
        }
        const better = lowerIsBetter ? tile.own < rival.value : tile.own > rival.value;
        return t(better ? "betterThan" : "worseThan", { bank: rival.bankName, value: show(rival.value) });
      }
      return tile.rivals.map((r) => `${r.bankName} ${show(r.value)}`).join(" · ");
    }
    return t("marketMedian", { value: tile.marketMedian === null ? "—" : show(tile.marketMedian) });
  };

  /**
   * Ответы на негатив сравниваем с рынком целиком: половина банков не отвечает
   * вовсе, и медиана схлопывается в ноль, хотя по сумме отзывов рынок отвечает
   * заметно чаще. При одном-двух соседях честнее прямое сравнение.
   */
  const answeredCompare: ReactNode =
    view.rivals.length > DIRECT_COMPARE_MAX && view.answeredMarket.share !== null
      ? t("marketAnswered", {
          value: percent(view.answeredMarket.share),
          silent: view.answeredMarket.silent,
          total: view.answeredMarket.total,
        })
      : compare(view.answered, percent);

  // Карта на 42 ячейки не читается: по умолчанию оставляем темы, где мы хуже
  // медианы соседей, остальное — под «Показать все темы».
  const ownName = view.bankName ?? "";
  const worseRows = view.heat.filter((row) => {
    const own = row.cells.find((c) => c.bankName === ownName)?.share;
    if (own === undefined) return false;
    const others = row.cells
      .filter((c) => c.bankName !== ownName)
      .map((c) => c.share)
      .sort((a, b) => a - b);
    if (!others.length) return false;
    const mid =
      others.length % 2
        ? others[(others.length - 1) / 2]
        : (others[others.length / 2 - 1] + others[others.length / 2]) / 2;
    return own > mid;
  });
  const heatRows = allRows || !worseRows.length ? view.heat : worseRows;
  const canExpand = worseRows.length > 0 && worseRows.length < view.heat.length;

  const alertTitle = (alert: MarketAlert) =>
    alert.kind === "negative_spike"
      ? t("alertSpike", { value: percent(alert.value) })
      : t("alertWave", { n: alert.value });
  const alertDetail = (alert: MarketAlert) =>
    alert.kind === "negative_spike"
      ? [
          t("alertUsual", { value: percent(alert.usual) }),
          alert.topCategory ? tc(alert.topCategory) : null,
          alert.version ? t("alertVersion", { version: alert.version }) : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : t("alertWaveHint", { n: Math.round(alert.usual) });

  return (
    <CabinetShell member={member} active="market" title={t("title")} subtitle={t("subtitle")} audience={audience}>
      {filters_}

      <section className="rz flex flex-col gap-3 rounded-[12px] border border-line bg-surface p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold tracking-[-0.02em]">{t("block1")}</h2>
          <p className="text-xs text-ink-faint">
            {view.rivals.length > 2 ? t("block1Hint") : t("block1HintFew")}
          </p>
        </div>
        <div className={`grid gap-3 sm:grid-cols-2 ${socialTile ? "xl:grid-cols-5" : "xl:grid-cols-4"}`}>
          <MarketTileCard
            index={0}
            locale={locale}
            label={t("avgRating")}
            value={view.rating.own === null ? null : rating(view.rating.own)}
            count={view.rating.own}
            compare={compare(view.rating, rating)}
          />
          <MarketTileCard
            index={1}
            locale={locale}
            label={t("negativeShare")}
            value={view.negative.own === null ? null : percent(view.negative.own)}
            count={view.negative.own}
            compare={compare(view.negative, percent, true)}
          />
          <MarketTileCard
            index={2}
            locale={locale}
            label={t("answeredNegative")}
            value={view.answered.own === null ? null : percent(view.answered.own)}
            count={view.answered.own}
            compare={view.answered.own === null ? t("answeredNone") : answeredCompare}
          />
          <MarketTileCard
            index={3}
            locale={locale}
            label={t("voice")}
            value={view.voice.own === null ? null : percent(view.voice.own)}
            count={view.voice.own}
            compare={t("voiceHint", { n: view.reviews })}
          />
          {socialTile}
        </div>
      </section>

      <section data-tour="heat" className="rv flex flex-col gap-3 rounded-[12px] border border-line bg-surface p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold tracking-[-0.02em]">{t("block2")}</h2>
          <p className="text-xs text-ink-faint">{t("block2Hint")}</p>
        </div>
        {view.heat.length ? (
          <>
            <p className="rounded-[10px] bg-surface-soft px-4 py-3 text-sm font-semibold leading-snug">
              {view.insight.worst
                ? t("heatWorst", {
                    topic: tc(view.insight.worst.category),
                    own: percent(view.insight.worst.own),
                    rival: percent(view.insight.worst.rival),
                  })
                : t("heatNoWorst")}
              {view.insight.best
                ? ` ${t("heatBest", {
                    topic: tc(view.insight.best.category),
                    own: percent(view.insight.best.own),
                    rival: percent(view.insight.best.rival),
                  })}`
                : ""}
            </p>
            <HeatMap
              rows={heatRows}
              banks={view.banks}
              ownBank={view.bankName ?? ""}
              selected={cell}
              nameOf={(category: MarketCategory) => tc(category)}
              labelOf={(share) => format.number(share, { style: "percent", maximumFractionDigits: 1 })}
              hrefOf={(bank, category) => href({ cell: `${bank}|${category}` })}
              headTopic={t("heatTopic")}
              headMarket={t("marketColumn")}
              cellTitle={(bank, topic, count) => t("heatCell", { bank, topic, n: count })}
            />
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <p className="text-xs text-ink-soft">{t("heatClick")}</p>
              {canExpand ? (
                <Link href={href({ rows: !allRows })} className="pr text-sm font-semibold text-accent hover:underline">
                  {t(allRows ? "heatWorseOnly" : "heatShowAll", { n: view.heat.length })}
                </Link>
              ) : null}
            </div>
          </>
        ) : (
          <p className="py-6 text-sm text-ink-faint">{t("heatEmpty")}</p>
        )}
      </section>

      <div className={`grid gap-4 ${view.alerts.length ? "lg:grid-cols-2" : ""}`}>
        {view.alerts.length ? (
          <section className="rv flex flex-col gap-3 rounded-[12px] border border-line bg-surface p-5">
            <h2 className="text-lg font-semibold tracking-[-0.02em]">{t("block3")}</h2>
            <p className="text-xs leading-relaxed text-ink-soft">{t("block3Hint")}</p>
            <AlertList
              alerts={view.alerts}
              titleOf={alertTitle}
              detailOf={alertDetail}
              dateOf={day}
              empty=""
            />
          </section>
        ) : null}

        <section className="rv flex flex-col gap-3 rounded-[12px] border border-line bg-surface p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold tracking-[-0.02em]">{t("block4")}</h2>
            {cell ? (
              <p className="text-xs font-semibold text-ink-faint">
                {cell.bankName} · {tc(cell.category)}
              </p>
            ) : null}
          </div>
          <QuoteList quotes={quotes} empty={t("quotesEmpty")} openLabel={t("openInStore")} dateOf={day} />
          <p className="mt-auto text-xs leading-relaxed text-ink-soft">{t("quotesHint")}</p>
        </section>
      </div>

      {view.alerts.length ? null : (
        <p className="rv px-5 text-xs leading-relaxed text-ink-soft">
          {t("block3")} · {t(weeksOfData < MIN_WEEKS ? "alertsShort" : "alertsEmpty", { weeks: MIN_WEEKS })}
        </p>
      )}

      {cardsBlock}
      {source_}
    </CabinetShell>
  );
}
