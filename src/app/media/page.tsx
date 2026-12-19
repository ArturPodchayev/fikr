import { Suspense, type CSSProperties } from "react";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { AlertList } from "@/components/cabinet/market-blocks";
import { currentMediaViewer, mediaCompanySlugs } from "@/server/admin/access";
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
import { Bar, Block, Empty, Gate, Name, Num, Row, Table, Tile, ToolShell } from "../admin/ui";
import { Chips, HeatMap } from "./blocks";
import { TopicsChart } from "./topics-chart";

/**
 * /media — срез всего рынка по публичным отзывам: рейтинг, тепловая карта тем,
 * алерты, кто отвечает и кто молчит, топ-тем недели. Текстов отзывов здесь нет
 * ни одного: только агрегаты, которые можно процитировать в публикации.
 *
 * Доступ: суперадмины и сотрудники компаний из MEDIA_COMPANY_SLUGS.
 */

export default function MediaPage(props: PageProps<"/media">) {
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

/** Дата точками: Intl для русского даёт то же, но подпись периода и чипы уже точками. */
const fullDay = (date: string) => date.split("-").reverse().join(".");

async function Media({ searchParams }: PageProps<"/media">) {
  await connection();
  const viewer = await currentMediaViewer();
  if (!viewer) {
    const slugs = mediaCompanySlugs();
    return (
      <Gate
        title="Срез рынка"
        hint={
          slugs.length
            ? `Раздел открыт команде fikrhaq и сотрудникам ${slugs.join(", ")}. Войдите в кабинет компании или на сайт через Telegram.`
            : "Переменная MEDIA_COMPANY_SLUGS не задана, поэтому раздел открыт только команде fikrhaq."
        }
        links={[
          { href: "/cabinet/login", label: "Кабинет компании" },
          { href: "/me", label: "Войти через Telegram" },
        ]}
      />
    );
  }

  const query = await searchParams;
  const segment: Segment = pick(query.seg, SEGMENTS) ?? "retail";
  const periods = SEGMENT_PERIODS[segment];
  const period: Period = pick(query.period, periods) ?? DEFAULT_PERIOD[segment];
  const view = await getMediaView(segment, period);

  // Словари тем и сегментов берём те же, что в кабинете: вторая копия названий
  // разошлась бы с первой.
  const t = await getTranslations({ locale: "ru", namespace: "cabinet.market" });
  const tc = await getTranslations({ locale: "ru", namespace: "cabinet.market.cat" });

  const num = (value: number) => new Intl.NumberFormat("ru").format(value);
  const percent = (value: number) =>
    new Intl.NumberFormat("ru", { style: "percent", maximumFractionDigits: 0 }).format(value);
  const rating = (value: number) =>
    new Intl.NumberFormat("ru", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
  const day = (date: string) =>
    new Intl.DateTimeFormat("ru", { day: "numeric", month: "short", timeZone: "UTC" }).format(
      new Date(`${date}T00:00:00Z`),
    );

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
      : t(`periodRange.${period}`);

  const chips = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <Chips
        index={0}
        chips={SEGMENTS.map((value) => ({
          key: value,
          label: t(`segments.${value}`),
          href: href({ seg: value }),
          active: value === segment,
        }))}
      />
      <Chips
        index={1}
        chips={periods.map((value) => ({
          key: value,
          label: t(`periods.${value}`),
          href: href({ period: value }),
          active: value === period,
        }))}
      />
      <Chips index={2} chips={[{ key: "lang", label: t("languages") }]} />
    </div>
  );

  const method = (
    <section className="rv flex flex-col gap-2 rounded-3xl bg-surface-soft p-5">
      <p className="text-xs leading-relaxed text-ink-soft">
        {t(`source.${segment}`, { n: view.totalReviews, period: span })}
      </p>
      <details className="text-xs text-ink-soft">
        <summary className="pr cursor-pointer font-bold text-brand">{t("methodTitle")}</summary>
        <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-4 leading-relaxed">
          {(["m1", "m2", "m3", "m4", "m5", "m6"] as const).map((key) => (
            <li key={key}>{t(`method.${segment}.${key}`)}</li>
          ))}
          <li>
            Тексты отзывов на этой странице не показываются: срез рынка — только цифры. Компании
            свои отзывы видят в кабинете.
          </li>
        </ul>
      </details>
    </section>
  );

  if (!view.banks.length) {
    return (
      <ToolShell title="Срез рынка" subtitle="Публичные отзывы, все компании сегмента" viewer={viewer} tabs={tabs(viewer)}>
        {chips}
        <Block title={t("noData")} first>
          <p className="text-sm leading-relaxed text-ink-soft">
            В сегменте {t(`segments.${segment}`).toLowerCase()} ни у одной компании не набралось{" "}
            {view.min} отзывов за период.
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
    <ToolShell
      title="Срез рынка"
      subtitle={`${t(`segments.${segment}`)} · ${span} · ${num(view.totalReviews)} отзывов`}
      viewer={viewer}
      tabs={tabs(viewer)}
    >
      {chips}

      <Block
        n={1}
        title="Рейтинг сегмента"
        hint={`В сравнении ${view.banks.length} из ${view.allBanks} компаний: порог — ${view.min} отзывов за период`}
        first
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <Tile
            index={0}
            label="Медиана оценки"
            value={view.medianRating === null ? DASH : rating(view.medianRating)}
            count={view.medianRating}
          />
          <Tile
            index={1}
            label="Медиана негатива"
            value={view.medianNegative === null ? DASH : percent(view.medianNegative)}
            count={view.medianNegative}
            tone="danger"
          />
          <Tile
            index={2}
            label="Ответов на негатив"
            value={view.marketAnswered === null ? DASH : percent(view.marketAnswered)}
            count={view.marketAnswered}
            hint="по рынку целиком, Google Play"
          />
        </div>
        <Table head={["#", "Компания", "Отзывов", "Оценка", "Негатив", "Ответы", "Объём"]} minWidth={680}>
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
                  {answers?.share === null || answers === undefined
                    ? DASH
                    : percent(answers.share)}
                </Num>
                <td className="w-[18%] px-2 py-2.5">
                  <Bar share={bank.reviews / peakReviews} title={`${bank.reviews} отзывов`} track />
                </td>
              </Row>
            );
          })}
        </Table>
      </Block>

      <Block n={2} title="Темы × компании" hint="% негативных отзывов компании по теме">
        {view.heat.length ? (
          <>
            <HeatMap
              rows={view.heat}
              banks={view.heatBanks}
              nameOf={(category: MarketCategory) => tc(category)}
              labelOf={(share) =>
                new Intl.NumberFormat("ru", { maximumFractionDigits: 1 }).format(share * 100)
              }
              headTopic={t("heatTopic")}
              cellTitle={(bank, topic, count) => t("heatCell", { bank, topic, n: count })}
            />
            <p className="text-xs text-ink-faint">
              В столбцах — самые крупные компании сегмента по числу отзывов. Число в ячейке — процент
              негативных отзывов компании по теме от всех её отзывов.
            </p>
          </>
        ) : (
          <Empty>{t("heatEmpty")}</Empty>
        )}
      </Block>

      <div className="grid gap-4 lg:grid-cols-2">
        <Block n={3} title="Кто отвечает, а кто молчит" hint="Ответы в Google Play на негативные отзывы">
          {view.answers.length ? (
            <div className="flex flex-col gap-4">
              <AnswerColumn
                title={`Отвечают (${answering.length})`}
                tone="ok"
                rows={answering}
                percent={percent}
                empty="На негатив в Google Play не ответил никто."
              />
              <AnswerColumn
                title={`Молчат (${silent.length})`}
                tone="danger"
                rows={silent}
                percent={percent}
                empty="Компаний, не ответивших ни разу, нет."
              />
            </div>
          ) : (
            <Empty>Негативных отзывов в Google Play за период нет.</Empty>
          )}
        </Block>

        <Block n={4} title={t("block3")} hint={t("block3Hint")}>
          <AlertList
            alerts={view.alerts}
            titleOf={alertTitle}
            detailOf={alertDetail}
            dateOf={day}
            empty={t(weeksOfData < MIN_WEEKS ? "alertsShort" : "alertsEmpty", { weeks: MIN_WEEKS })}
          />
        </Block>
      </div>

      {/* Период не дублируем в шапке блока: он уже внутри графика, который уходит в PNG. */}
      <Block n={5} title="Топ-тем недели" hint="Столбики — негатив недели, бледные — неделей раньше">
        {view.topics.length ? (
          <>
            <TopicsChart
              bars={view.topics.map((topic) => ({
                label: tc(topic.category),
                count: topic.count,
                prev: topic.prev,
              }))}
              title={`Топ-тем недели · ${t(`segments.${segment}`).toLowerCase()}${
                view.weekTo ? ` · неделя до ${fullDay(view.weekTo)}` : ""
              }`}
              caption="Негативных отзывов за неделю"
              source={`fikrhaq · публичные отзывы в Google Play, App Store и картах · ${span}`}
              prevLabel="Неделей раньше"
              downloadName={`fikrhaq-temy-${segment}-${view.weekTo ?? "week"}.png`}
              downloadLabel="Скачать PNG"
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
                      {percent(topic.share)} негатива недели
                    </span>
                    <span
                      className={`ml-auto text-xs font-bold tabular-nums ${
                        delta > 0 ? "text-danger" : delta < 0 ? "text-ok" : "text-ink-faint"
                      }`}
                    >
                      {delta > 0 ? `+${delta}` : delta < 0 ? delta : "±0"} к прошлой неделе
                    </span>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <Empty>За последнюю неделю данных негативных отзывов с темой нет.</Empty>
        )}
        <p className="text-xs leading-relaxed text-ink-faint">
          Неделя — последние {WEEK_DAYS} дней выгрузки, а не календарная: выгрузки по площадкам
          кончаются в разные дни. Показываем до {TOP_TOPICS} тем; темы без содержания («похвала»,
          «негатив», «другое») в топ не идут.
        </p>
      </Block>

      <section className="rv flex flex-wrap items-center gap-3 rounded-3xl bg-surface p-5 shadow-card">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-extrabold tracking-[-0.02em]">Выгрузка</h2>
          <p className="text-xs leading-relaxed text-ink-faint">
            CSV с рейтингом, ответами и темами недели по текущему сегменту и периоду. Разделитель —
            точка с запятой, кодировка UTF-8 с BOM: Excel открывает без «Мастера импорта».
          </p>
        </div>
        <a
          href={`/media/export?seg=${segment}&period=${period}`}
          className="pr rounded-2xl bg-brand px-4 py-2.5 text-sm font-bold text-white"
        >
          Скачать CSV
        </a>
      </section>

      {method}
    </ToolShell>
  );
}

function tabs(viewer: { kind: string }) {
  const site = { href: "/", label: "Сайт" };
  const market = { href: "/media", label: "Рынок", active: true };
  return viewer.kind === "superadmin"
    ? [{ href: "/admin", label: "Разбор" }, market, site]
    : [market, site];
}

/** Колонка «отвечают»/«молчат»: доля ответов и сколько негатива за ней стоит. */
function AnswerColumn({
  title,
  rows,
  tone,
  percent,
  empty,
}: {
  title: string;
  rows: { bankName: string; negatives: number; answered: number; share: number | null }[];
  tone: "ok" | "danger";
  percent: (value: number) => string;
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
                <Bar
                  share={row.share ?? 0}
                  tone={tone}
                  title={`${row.answered} из ${row.negatives} негативных`}
                  track
                />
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
