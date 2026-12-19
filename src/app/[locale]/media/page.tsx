import { Suspense, type CSSProperties } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { AlertList } from "@/components/cabinet/market-blocks";
import { Bar, Block, Empty, Gate, Name, Num, Row, Table, Tile, ToolShell } from "@/components/tools";
import { mediaAccess, mediaCompanySlugs, type AdminViewer } from "@/server/admin/access";
import {
  DEFAULT_PERIOD,
  MIN_WEEKS,
  negativeShare,
  SEGMENT_PERIODS,
  SEGMENTS,
  type MarketAlert,
  type MarketCategory,
  type Period,
  type Segment,
} from "@/server/cabinet/market-metrics";
import { getMediaView, TOP_TOPICS, WEEK_DAYS } from "@/server/media/market";
import { toLocale } from "../cabinet/guard";
import { Chips, HeatMap } from "./blocks";
import { TopicsChart } from "./topics-chart";

/**
 * /media — срез всего рынка по публичным отзывам: рейтинг, тепловая карта тем,
 * кто отвечает и кто молчит, алерты, топ-тем недели. Текстов отзывов здесь нет
 * ни одного: только агрегаты, которые можно процитировать в публикации.
 *
 * Доступ: суперадмины и сотрудники компаний из MEDIA_COMPANY_SLUGS.
 * Язык — uz и ru: редакции читают и пишут на обоих.
 */

export default function MediaPage(props: PageProps<"/[locale]/media">) {
  return (
    <Suspense fallback={<Skeleton />}>
      <Media {...props} />
    </Suspense>
  );
}

function Skeleton() {
  return (
    <div className="light flex min-h-full flex-1 flex-col gap-5 bg-background p-6" aria-hidden>
      <div className="sk h-10 w-64 rounded-2xl" />
      <div className="sk h-24 rounded-3xl" />
      <div className="sk h-80 rounded-3xl" />
    </div>
  );
}

const DASH = "—";

function pick<T extends string>(value: string | string[] | undefined, allowed: readonly T[]): T | null {
  const first = Array.isArray(value) ? value[0] : value;
  return first && (allowed as readonly string[]).includes(first) ? (first as T) : null;
}

/** Дата точками в обоих языках: Intl для uz даёт 23/09/2026, а чипы периода написаны точками. */
const fullDay = (date: string) => date.split("-").reverse().join(".");

async function Media({ params, searchParams }: PageProps<"/[locale]/media">) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await connection();

  const t = await getTranslations("media");
  const access = await mediaAccess();
  // Не вошёл — на вход в кабинет и обратно сюда: отказом тут помочь нечем.
  const prefix = locale === "ru" ? "/ru" : "";
  if (access.status === "anon") {
    redirect(`${prefix}/cabinet/login?next=${encodeURIComponent(`${prefix}/media`)}`);
  }
  if (access.status !== "ok") {
    const slugs = mediaCompanySlugs();
    return (
      <Gate
        title={t("title")}
        hint={slugs.length ? t("gate.hint", { companies: slugs.join(", ") }) : t("gate.hintNoCompanies")}
        links={[
          { href: `${prefix}/cabinet/login`, label: t("gate.cabinet") },
          { href: `${prefix}/me`, label: t("gate.telegram") },
        ]}
      />
    );
  }
  const viewer = access.viewer;

  const query = await searchParams;
  const segment: Segment = pick(query.seg, SEGMENTS) ?? "retail";
  const periods = SEGMENT_PERIODS[segment];
  const period: Period = pick(query.period, periods) ?? DEFAULT_PERIOD[segment];
  const view = await getMediaView(segment, period);

  // Названия тем, сегментов и алерты берём из словаря кабинета: вторая копия
  // тех же названий разошлась бы с первой.
  const tm = await getTranslations("cabinet.market");
  const tc = await getTranslations("cabinet.market.cat");
  const format = await getFormatter();

  const num = (value: number) => format.number(value);
  const percent = (value: number) => format.number(value, { style: "percent", maximumFractionDigits: 0 });
  const rating = (value: number) =>
    format.number(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const day = (date: string) =>
    format.dateTime(new Date(`${date}T00:00:00Z`), { day: "numeric", month: "short", timeZone: "UTC" });

  const href = (next: { seg?: Segment; period?: Period }) => {
    const seg = next.seg ?? segment;
    const params = new URLSearchParams({
      seg,
      period: next.seg ? DEFAULT_PERIOD[next.seg] : (next.period ?? period),
    });
    return `/media?${params.toString()}`;
  };

  const span =
    view.dateFrom && view.dateTo
      ? `${fullDay(view.dateFrom)} — ${fullDay(view.dateTo)}`
      : tm(`periodRange.${period}`);

  const chips = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <Chips
        index={0}
        chips={SEGMENTS.map((value) => ({
          key: value,
          label: tm(`segments.${value}`),
          href: href({ seg: value }),
          active: value === segment,
        }))}
      />
      <Chips
        index={1}
        chips={periods.map((value) => ({
          key: value,
          label: tm(`periods.${value}`),
          href: href({ period: value }),
          active: value === period,
        }))}
      />
      <Chips index={2} chips={[{ key: "lang", label: tm("languages") }]} />
    </div>
  );

  const method = (
    <section className="rv flex flex-col gap-2 rounded-3xl bg-surface-soft p-5">
      <p className="text-xs leading-relaxed text-ink-soft">
        {tm(`source.${segment}`, { n: view.totalReviews, period: span })}
      </p>
      <details className="text-xs text-ink-soft">
        <summary className="pr cursor-pointer font-bold text-brand">{tm("methodTitle")}</summary>
        <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-4 leading-relaxed">
          {(["m1", "m2", "m3", "m4", "m5", "m6"] as const).map((key) => (
            <li key={key}>{tm(`method.${segment}.${key}`)}</li>
          ))}
          <li>{t("methodExtra")}</li>
        </ul>
      </details>
    </section>
  );

  const tabs = tabsFor(viewer, locale, {
    admin: t("tab.admin"),
    market: t("tab.market"),
    site: t("tab.site"),
  });

  if (!view.banks.length) {
    return (
      <ToolShell title={t("title")} subtitle={tm("subtitle")} viewer={viewer} tabs={tabs}>
        {chips}
        <Block title={tm("noData")} first>
          <p className="text-sm leading-relaxed text-ink-soft">
            {t("noData", { segment: tm(`segments.${segment}`), min: view.min })}
          </p>
        </Block>
        {method}
      </ToolShell>
    );
  }

  const peakReviews = Math.max(...view.banks.map((b) => b.reviews));
  // Граница — не «половина», а ноль: «молчит» значит не ответил ни разу.
  const answering = view.answers.filter((r) => r.answered > 0);
  const silent = view.answers.filter((r) => r.answered === 0);
  // Недель данных в выборке: меньше восьми — алерты считать не из чего.
  const weeksOfData =
    view.dateFrom && view.dateTo
      ? Math.round((Date.parse(view.dateTo) - Date.parse(view.dateFrom)) / (7 * 86400 * 1000))
      : 0;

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

  return (
    <ToolShell
      title={t("title")}
      subtitle={t("subtitle", { segment: tm(`segments.${segment}`), period: span, n: view.totalReviews })}
      viewer={viewer}
      tabs={tabs}
    >
      {chips}

      <Block
        n={1}
        title={t("block1")}
        hint={t("block1Hint", { shown: view.banks.length, all: view.allBanks, min: view.min })}
        first
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <Tile
            index={0}
            label={t("medianRating")}
            value={view.medianRating === null ? DASH : rating(view.medianRating)}
            count={view.medianRating}
          />
          <Tile
            index={1}
            label={t("medianNegative")}
            value={view.medianNegative === null ? DASH : percent(view.medianNegative)}
            count={view.medianNegative}
            tone="danger"
          />
          <Tile
            index={2}
            label={t("answered")}
            value={view.marketAnswered === null ? DASH : percent(view.marketAnswered)}
            count={view.marketAnswered}
            hint={t("answeredHint")}
          />
        </div>
        <Table
          head={[
            t("col.place"),
            t("col.company"),
            t("col.reviews"),
            t("col.rating"),
            t("col.negative"),
            t("col.answers"),
            t("col.volume"),
          ]}
          minWidth={680}
        >
          {view.banks.map((bank, i) => {
            const answers = view.answers.find((r) => r.bankName === bank.bankName);
            return (
              <Row key={bank.bankName} index={i}>
                <Name>{i + 1}</Name>
                <td className="px-2 py-2.5 font-bold">{bank.bankName}</td>
                <Num>{num(bank.reviews)}</Num>
                <Num>{bank.avgRating === null ? DASH : rating(bank.avgRating)}</Num>
                <Num>{percent(negativeShare(bank))}</Num>
                <Num dim={!answers || answers.share === null}>
                  {answers === undefined || answers.share === null ? DASH : percent(answers.share)}
                </Num>
                <td className="w-[18%] px-2 py-2.5">
                  <Bar
                    share={bank.reviews / peakReviews}
                    title={t("reviewsCount", { n: bank.reviews })}
                    track
                  />
                </td>
              </Row>
            );
          })}
        </Table>
      </Block>

      <Block n={2} title={t("block2")} hint={t("block2Hint")}>
        {view.heat.length ? (
          <>
            <HeatMap
              rows={view.heat}
              banks={view.heatBanks}
              nameOf={(category: MarketCategory) => tc(category)}
              labelOf={(share) => format.number(share * 100, { maximumFractionDigits: 1 })}
              headTopic={tm("heatTopic")}
              cellTitle={(bank, topic, count) => tm("heatCell", { bank, topic, n: count })}
            />
            <p className="text-xs text-ink-faint">{t("block2Note")}</p>
          </>
        ) : (
          <Empty>{tm("heatEmpty")}</Empty>
        )}
      </Block>

      <div className="grid gap-4 lg:grid-cols-2">
        <Block n={3} title={t("block3")} hint={t("block3Hint")}>
          {view.answers.length ? (
            <div className="flex flex-col gap-4">
              <AnswerColumn
                title={t("answering", { n: answering.length })}
                tone="ok"
                rows={answering}
                percent={percent}
                titleOf={(row) => t("answersOf", { answered: row.answered, negatives: row.negatives })}
                empty={t("answeringEmpty")}
              />
              <AnswerColumn
                title={t("silent", { n: silent.length })}
                tone="danger"
                rows={silent}
                percent={percent}
                titleOf={(row) => t("answersOf", { answered: row.answered, negatives: row.negatives })}
                empty={t("silentEmpty")}
              />
            </div>
          ) : (
            <Empty>{t("answersEmpty")}</Empty>
          )}
        </Block>

        <Block n={4} title={tm("block3")} hint={tm("block3Hint")}>
          <AlertList
            alerts={view.alerts}
            titleOf={alertTitle}
            detailOf={alertDetail}
            dateOf={day}
            empty={tm(weeksOfData < MIN_WEEKS ? "alertsShort" : "alertsEmpty", { weeks: MIN_WEEKS })}
          />
        </Block>
      </div>

      {/* Период не дублируем в шапке блока: он уже внутри графика, который уходит в PNG. */}
      <Block n={5} title={t("block5")} hint={t("block5Hint")}>
        {view.topics.length ? (
          <>
            <TopicsChart
              bars={view.topics.map((topic) => ({
                label: tc(topic.category),
                count: topic.count,
                prev: topic.prev,
              }))}
              title={t("chartTitle", {
                segment: tm(`segments.${segment}`).toLowerCase(),
                date: view.weekTo ? fullDay(view.weekTo) : span,
              })}
              caption={t("chartCaption")}
              source={t("chartSource", { period: span })}
              prevLabel={t("chartPrev")}
              downloadName={`fikrhaq-${segment}-${view.weekTo ?? "week"}.png`}
              downloadLabel={t("downloadPng")}
            />
            <ul className="flex flex-col divide-y divide-line">
              {view.topics.map((topic, i) => {
                const delta = topic.count - topic.prev;
                return (
                  <li
                    key={topic.category}
                    style={{ "--i": Math.min(i, 8) } as CSSProperties}
                    className="rv st flex flex-wrap items-baseline gap-x-2 py-2 text-sm first:pt-0 last:pb-0"
                  >
                    <span className="font-bold">{tc(topic.category)}</span>
                    <span className="tabular-nums text-ink-soft">{topic.count}</span>
                    <span className="text-xs text-ink-faint">
                      {t("topicShare", { value: percent(topic.share) })}
                    </span>
                    <span
                      className={`ml-auto text-xs font-bold tabular-nums ${
                        delta > 0 ? "text-danger" : delta < 0 ? "text-ok" : "text-ink-faint"
                      }`}
                    >
                      {t("topicDelta", { delta: delta > 0 ? `+${delta}` : delta < 0 ? delta : "±0" })}
                    </span>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <Empty>{t("topicsEmpty")}</Empty>
        )}
        <p className="text-xs leading-relaxed text-ink-faint">
          {t("topicsNote", { days: WEEK_DAYS, max: TOP_TOPICS })}
        </p>
      </Block>

      <section className="rv flex flex-wrap items-center gap-3 rounded-3xl bg-surface p-5 shadow-card">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-extrabold tracking-[-0.02em]">{t("exportTitle")}</h2>
          <p className="text-xs leading-relaxed text-ink-faint">{t("exportHint")}</p>
        </div>
        <a
          href={`/${locale}/media/export?seg=${segment}&period=${period}`}
          className="pr rounded-2xl bg-brand px-4 py-2.5 text-sm font-bold text-white"
        >
          {t("downloadCsv")}
        </a>
      </section>

      {method}
    </ToolShell>
  );
}

/** Вкладки: «Разбор» ведёт в /admin и только для суперадминов — он русский и не локализован. */
function tabsFor(
  viewer: AdminViewer,
  locale: string,
  labels: { admin: string; market: string; site: string },
) {
  const site = { href: `/${locale}`, label: labels.site };
  const market = { href: `/${locale}/media`, label: labels.market, active: true };
  return viewer.kind === "superadmin"
    ? [{ href: "/admin", label: labels.admin }, market, site]
    : [market, site];
}

/** Колонка «отвечают»/«молчат»: доля ответов и сколько негатива за ней стоит. */
function AnswerColumn({
  title,
  rows,
  tone,
  percent,
  titleOf,
  empty,
}: {
  title: string;
  rows: { bankName: string; negatives: number; answered: number; share: number | null }[];
  tone: "ok" | "danger";
  percent: (value: number) => string;
  titleOf: (row: { answered: number; negatives: number }) => string;
  empty: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-[13px] font-bold uppercase tracking-wide text-ink-faint">{title}</h3>
      {rows.length ? (
        <ul className="flex flex-col gap-1.5">
          {rows.map((row, i) => (
            <li
              key={row.bankName}
              style={{ "--i": Math.min(i, 8) } as CSSProperties}
              className="rv st flex items-center gap-3"
            >
              <span className="w-[38%] min-w-0 truncate text-sm font-bold">{row.bankName}</span>
              <span className="block min-w-0 flex-1">
                <Bar share={row.share ?? 0} tone={tone} title={titleOf(row)} track />
              </span>
              <span className="w-14 shrink-0 text-right text-sm font-bold tabular-nums">
                {row.share === null ? DASH : percent(row.share)}
              </span>
              <span className="w-20 shrink-0 text-right text-[11px] text-ink-faint tabular-nums">
                {row.answered}/{row.negatives}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-ink-faint">{empty}</p>
      )}
    </div>
  );
}
