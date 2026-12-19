import { Suspense, type CSSProperties } from "react";
import { connection } from "next/server";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { HowCounted, KpiCard } from "@/components/cabinet/dashboard-cards";
import { AnsweredBars, MonthLines, PairedBars, RatingScatter } from "@/components/cabinet/market-charts";
import { MarketSwitch } from "@/components/cabinet/market-switch";
import { CabinetShell, CabinetSkeleton } from "@/components/cabinet/shell";
import { CountUp } from "@/components/motion";
import { defaultSegment, getMarketView } from "@/server/cabinet/market";
import { DEFAULT_PERIOD, PERIODS, SEGMENTS, type Period, type Segment } from "@/server/cabinet/market-metrics";
import { requireMember, toLocale } from "../guard";

type Props = PageProps<"/[locale]/cabinet/market">;

export default function MarketPage(props: Props) {
  return (
    <Suspense fallback={<CabinetSkeleton />}>
      <Market {...props} />
    </Suspense>
  );
}

function pick<T extends string>(value: string | string[] | undefined, allowed: readonly T[]): T | null {
  const one = Array.isArray(value) ? value[0] : value;
  return one && (allowed as readonly string[]).includes(one) ? (one as T) : null;
}

/**
 * «Конкуренты»: агрегаты публичных отзывов о банках. Это не отзывы fikrhaq —
 * источник, сегмент и период подписаны под блоком, чужих текстов не показываем.
 */
async function Market({ params, searchParams }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await connection();
  const member = await requireMember(locale);

  const query = await searchParams;
  const segment: Segment = pick(query.seg, SEGMENTS) ?? (await defaultSegment(member.companySlug));
  const period: Period = pick(query.period, PERIODS) ?? DEFAULT_PERIOD[segment];
  const data = await getMarketView(member.companySlug, segment, period);

  const t = await getTranslations("cabinet.market");
  const tc = await getTranslations("cabinet.market.cat");
  const format = await getFormatter();
  const percent = (v: number) => format.number(v, { style: "percent", maximumFractionDigits: 0 });
  const monthLabel = (month: string) =>
    format.dateTime(new Date(`${month}-01T00:00:00Z`), { month: "short", timeZone: "UTC" });

  // Смена сегмента возвращает его период по умолчанию: у бизнеса и розницы
  // разная плотность данных, и переносить чужой период смысла нет.
  const href = (next: { seg?: Segment; period?: Period }) =>
    next.seg
      ? `/cabinet/market?seg=${next.seg}&period=${DEFAULT_PERIOD[next.seg]}`
      : `/cabinet/market?seg=${segment}&period=${next.period ?? period}`;

  const switches = (
    <div className="rz flex flex-wrap items-end gap-x-5 gap-y-3">
      <MarketSwitch
        label={t("segmentLabel")}
        active={segment}
        hrefOf={(value) => href({ seg: value })}
        options={SEGMENTS.map((value) => ({ value, label: t(`segments.${value}`) }))}
      />
      <MarketSwitch
        label={t("periodLabel")}
        active={period}
        hrefOf={(value) => href({ period: value })}
        options={PERIODS.map((value) => ({ value, label: t(`periods.${value}`) }))}
      />
    </div>
  );

  const source = (
    <section className="rv flex flex-col gap-2 rounded-3xl bg-surface-soft p-5">
      <p className="text-xs leading-relaxed text-ink-soft">
        {t(`source.${segment}`, { n: data.totalReviews, period: t(`periodRange.${period}`) })}
      </p>
      <details className="text-xs text-ink-soft">
        <summary className="pr cursor-pointer font-bold text-brand">{t("methodTitle")}</summary>
        <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-4 leading-relaxed">
          {(["m1", "m2", "m3", "m4", "m5", "m6"] as const).map((key) => (
            <li key={key}>{t(`method.${segment}.${key}`)}</li>
          ))}
        </ul>
      </details>
    </section>
  );

  if (!data.enough) {
    return (
      <CabinetShell member={member} active="market" title={t("title")} subtitle={t("subtitle")}>
        {switches}
        <section className="rz flex flex-col gap-2 rounded-3xl bg-surface p-6 shadow-card">
          <h2 className="text-lg font-extrabold tracking-[-0.02em]">{t("noData")}</h2>
          <p className="text-sm leading-relaxed text-ink-soft">
            {data.found ? t("fewReviews", { n: data.reviews, min: data.min }) : t(`notInData.${segment}`)}
          </p>
        </section>
        {source}
      </CabinetShell>
    );
  }

  const gaps = data.gaps.filter((g) => g.own > 0 || g.market > 0).slice(0, 7);

  return (
    <CabinetShell member={member} active="market" title={t("title")} subtitle={t("subtitle")}>
      {switches}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          accent
          index={0}
          label={t("ratingPlace")}
          value={
            data.ratingPlace ? (
              <>
                #
                <CountUp value={data.ratingPlace.place} text={String(data.ratingPlace.place)} locale={locale} />
              </>
            ) : (
              t("noValue")
            )
          }
          hint={data.ratingPlace ? t("ofBanks", { total: data.ratingPlace.total }) : undefined}
        />
        <KpiCard
          index={1}
          label={t("avgRating")}
          value={
            data.avgRating === null
              ? t("noValue")
              : format.number(data.avgRating, { maximumFractionDigits: 2, minimumFractionDigits: 2 })
          }
          hint={t("reviewsCount", { n: data.reviews })}
        />
        <KpiCard
          index={2}
          label={t("negativePlace")}
          value={
            data.negativePlace ? (
              <>
                #
                <CountUp value={data.negativePlace.place} text={String(data.negativePlace.place)} locale={locale} />
              </>
            ) : (
              t("noValue")
            )
          }
          hint={data.negativePlace ? t("ofBanks", { total: data.negativePlace.total }) : undefined}
        />
        <KpiCard index={3} label={t("negativeShare")} value={percent(data.negative)} hint={t("negativeHint")} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <section className="rv flex flex-col gap-3 rounded-3xl bg-surface p-5 shadow-card">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-extrabold tracking-[-0.02em]">{t("scatter")}</h2>
            <HowCounted label={t("howCounted")} text={t("scatterHint")} />
          </div>
          <RatingScatter
            points={data.points}
            axisRating={t("axisRating")}
            axisNegative={t("axisNegative")}
            youLabel={t("you")}
          />
        </section>

        <section className="rv flex flex-col gap-3 rounded-3xl bg-surface p-5 shadow-card">
          <h2 className="text-lg font-extrabold tracking-[-0.02em]">{t("answered")}</h2>
          <p className="text-xs leading-relaxed text-ink-faint">{t("answeredHint")}</p>
          <AnsweredBars
            rows={[
              { key: "own", label: t("you"), value: data.answered.own, own: true },
              { key: "median", label: t("marketMedian"), value: data.answered.median },
              {
                key: "best",
                label: data.answered.bestBank ? t("bestBank", { bank: data.answered.bestBank }) : t("best"),
                value: data.answered.best,
              },
            ]}
          />
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rv flex flex-col gap-3 rounded-3xl bg-surface p-5 shadow-card">
          <h2 className="text-lg font-extrabold tracking-[-0.02em]">{t("topics")}</h2>
          <ul className="flex flex-col gap-2">
            {data.insights.worse ? (
              <li className="rounded-2xl bg-danger-soft px-4 py-3 text-sm font-semibold leading-snug text-danger">
                {t("insightWorse", {
                  topic: tc(data.insights.worse.category),
                  own: percent(data.insights.worse.own),
                  market: percent(data.insights.worse.market),
                })}
              </li>
            ) : null}
            {data.insights.better ? (
              <li className="rounded-2xl bg-brand-soft px-4 py-3 text-sm font-semibold leading-snug text-brand">
                {t("insightBetter", {
                  topic: tc(data.insights.better.category),
                  own: percent(data.insights.better.own),
                  market: percent(data.insights.better.market),
                })}
              </li>
            ) : null}
            {!data.insights.worse && !data.insights.better ? (
              <li className="rounded-2xl bg-surface-soft px-4 py-3 text-sm leading-snug text-ink-soft">
                {t("insightsEmpty")}
              </li>
            ) : null}
          </ul>
          {gaps.length ? (
            <PairedBars
              rows={gaps.map((g) => ({
                key: g.category,
                name: tc(g.category),
                own: g.own,
                market: g.market,
                ownCount: g.ownCount,
              }))}
              youLabel={t("you")}
              marketLabel={t("market")}
            />
          ) : (
            <p className="py-6 text-center text-sm text-ink-faint">{t("topicsEmpty")}</p>
          )}
        </section>

        <section className="rv flex flex-col gap-3 rounded-3xl bg-surface p-5 shadow-card">
          <h2 className="text-lg font-extrabold tracking-[-0.02em]">{t("monthly")}</h2>
          <p className="text-xs leading-relaxed text-ink-faint">{t("monthlyHint")}</p>
          <MonthLines
            months={data.months}
            youLabel={t("you")}
            marketLabel={t("market")}
            labelOf={monthLabel}
          />
        </section>
      </div>

      <section className="rv flex flex-col gap-3 rounded-3xl bg-surface p-5 shadow-card">
        <h2 className="text-lg font-extrabold tracking-[-0.02em]">{t("rivals")}</h2>
        <p className="text-xs leading-relaxed text-ink-faint">{t("rivalsHint")}</p>
        <ul className="grid gap-3 sm:grid-cols-3">
          {data.rivals.map((rival, i) => (
            <li
              key={rival.bankName}
              style={{ "--i": i } as CSSProperties}
              className="rv st lift flex flex-col gap-2 rounded-2xl bg-surface-soft p-4"
            >
              <p className="text-[15px] font-extrabold leading-tight tracking-[-0.02em]">{rival.bankName}</p>
              <p className="text-xs text-ink-faint">{t("reviewsCount", { n: rival.reviews })}</p>
              <dl className="flex gap-5 text-sm">
                <div>
                  <dt className="text-xs text-ink-faint">{t("avgRatingShort")}</dt>
                  <dd className="font-extrabold tabular-nums">
                    {rival.avgRating === null
                      ? "—"
                      : format.number(rival.avgRating, { maximumFractionDigits: 2, minimumFractionDigits: 2 })}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-faint">{t("negativeShort")}</dt>
                  <dd className="font-extrabold tabular-nums">{percent(rival.negative)}</dd>
                </div>
              </dl>
              <p className="mt-auto border-t border-line pt-2 text-xs leading-snug text-ink-soft">
                {rival.topCategory ? t("rivalTopic", { topic: tc(rival.topCategory) }) : t("rivalNoTopic")}
              </p>
            </li>
          ))}
        </ul>
      </section>

      {source}
    </CabinetShell>
  );
}
