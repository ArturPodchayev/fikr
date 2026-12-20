import { Fragment, type CSSProperties, type ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import type { NegativeTrend, TopicGap } from "@/server/cabinet/overview-metrics";

/**
 * Блоки обзора: шапка «место и негатив против рынка», спарклайн тренда,
 * строки тем и список всплесков.
 *
 * Все цвета — токенами темы (var(--foreground), var(--ink-faint)): обзор одинаково
 * читается в светлой и тёмной теме, графики перекрашиваются вместе с ней.
 * Цветом помечено только то, на что нужно реагировать: хуже рынка — тёплым,
 * всё остальное — серым. Орхидеи в графиках нет.
 */

/** Дельта в процентных пунктах. Для негатива «вниз» — хорошо. */
export function PointsDelta({
  delta,
  text,
  goodWhen = "down",
  empty,
}: {
  delta: number | null;
  text: string;
  goodWhen?: "up" | "down";
  /** Нечего сравнивать: пишем словами, а не красным −100 %. */
  empty: string;
}) {
  if (delta === null) {
    return <span className="text-xs font-semibold text-ink-faint">{empty}</span>;
  }
  if (Math.abs(delta) < 0.005) {
    return <span className="text-xs font-semibold text-ink-soft">{text}</span>;
  }
  const good = (delta > 0 ? "up" : "down") === goodWhen;
  return (
    <span
      className={`rounded-full px-2 py-1 text-xs font-semibold tabular-nums ${
        good ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger"
      }`}
    >
      {text}
    </span>
  );
}

/**
 * Шапка обзора: место среди банков и доля негатива против рынка.
 * Полоса под числом — сравнение с рынком: наш уровень и засечка рынка на той же шкале.
 */
export function HeroStrip({
  place,
  total,
  placeLabel,
  negative,
  negativeLabel,
  marketLabel,
  own,
  market,
  delta,
  source,
  more,
  href,
}: {
  place: number;
  /** «из 11 банков» — словами, с числом внутри. */
  total: string;
  placeLabel: string;
  negative: string;
  negativeLabel: string;
  marketLabel: string;
  own: number;
  market: number;
  delta: ReactNode;
  source: string;
  more: string;
  href: string;
}) {
  // Шкала до 1,25 от худшего из двух: столбик не упирается в край, а разница видна.
  const scale = Math.max(own, market, 0.01) * 1.25;
  return (
    <section className="rz flex flex-col gap-4 rounded-[12px] border border-line bg-surface p-5 sm:flex-row sm:items-center sm:gap-7">
      <div className="flex shrink-0 items-center gap-3">
        <p className="text-[40px] font-semibold leading-[0.95] tracking-[-0.03em] tabular-nums">
          #{place}
        </p>
        <p className="max-w-[9rem] text-[13px] font-semibold leading-snug text-ink-soft">
          {placeLabel}
          <span className="block font-semibold text-ink-faint tabular-nums">{total}</span>
        </p>
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="text-[13px] font-semibold text-ink-soft">{negativeLabel}</h2>
          <p className="text-[22px] font-semibold leading-none tracking-[-0.03em] tabular-nums">
            {negative}
          </p>
          {delta}
        </div>
        <div className="relative mt-2.5 h-2.5 w-full rounded-full bg-surface-soft">
          <div
            className="grow absolute inset-y-0 left-0 rounded-full bg-line-strong"
            style={{ width: `${Math.round((own / scale) * 100)}%` }}
          />
          {/* Засечка рынка: с чем сравниваем, на той же шкале. */}
          <span
            aria-hidden
            className="absolute -top-[5px] h-5 w-[3px] rounded-full bg-foreground outline outline-2 outline-surface"
            style={{ left: `${Math.round((market / scale) * 100)}%` }}
          />
        </div>
        <p className="mt-1.5 text-xs text-ink-faint">{marketLabel}</p>
      </div>

      <div className="flex shrink-0 items-center gap-3">
        <p className="hidden max-w-[11rem] text-xs leading-snug text-ink-faint lg:block">{source}</p>
        <Link
          href={href}
          className="pr flex h-11 shrink-0 items-center rounded-[10px] border border-line-strong bg-surface px-4 text-sm font-semibold text-foreground"
        >
          {more}
        </Link>
      </div>
    </section>
  );
}

/**
 * Спарклайн тренда негатива: мы сплошной орхидеей, медиана рынка — серым
 * пунктиром. Точки, где отзывов мало, в линию не входят и рисуются разрывом.
 */
export function NegativeSparkline({
  trend,
  pointTitle,
  percent,
  labelOf,
}: {
  trend: NegativeTrend;
  pointTitle: (point: NegativeTrend["points"][number]) => string;
  percent: (v: number) => string;
  labelOf: (date: string) => string;
}) {
  const W = 300;
  const H = 80;
  const points = trend.points;
  const values = points.flatMap((p) => [p.own, p.market].filter((v): v is number => v !== null));
  const top = Math.max(...values, 0.02) * 1.15;
  const x = (i: number) => (points.length > 1 ? (i / (points.length - 1)) * W : W / 2);
  const y = (v: number) => H - (v / top) * H;

  /** Разрыв на пустых точках: линия не додумывает недель, которых нет. */
  const path = (pick: (p: NegativeTrend["points"][number]) => number | null) => {
    let d = "";
    let open = false;
    points.forEach((p, i) => {
      const v = pick(p);
      if (v === null) {
        open = false;
        return;
      }
      d += `${open ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
      open = true;
    });
    return d;
  };

  const first = points[0];
  const last = points[points.length - 1];
  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="h-20 w-full overflow-visible"
          role="img"
          aria-label={`${percent(last?.own ?? 0)} / ${percent(last?.market ?? 0)}`}
        >
          <path
            d={path((p) => p.market)}
            fill="none"
            stroke="var(--ink-faint)"
            strokeWidth={1.2}
            strokeDasharray="4 3"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d={path((p) => p.own)}
            fill="none"
            stroke="var(--foreground)"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
          {points.map((p, i) =>
            p.own === null ? null : (
              <circle
                key={p.from}
                cx={x(i)}
                cy={y(p.own)}
                r={i === points.length - 1 ? 4 : 2.5}
                fill="var(--foreground)"
                vectorEffect="non-scaling-stroke"
              >
                <title>{pointTitle(p)}</title>
              </circle>
            ),
          )}
        </svg>
      </div>
      <div className="flex items-baseline justify-between text-xs text-ink-faint tabular-nums">
        <span>{first ? labelOf(first.from) : ""}</span>
        <span>{last ? labelOf(last.to) : ""}</span>
      </div>
    </div>
  );
}

/**
 * Темы: наша доля негатива по теме — тёплой ячейкой, рядом медиана рынка и
 * разрыв в процентных пунктах. Нажатие открывает отзывы по этой теме.
 */
export function TopicGapRows({
  gaps,
  nameOf,
  percent,
  points,
  hrefOf,
  marketLabel,
  noMarket,
  countLabel,
}: {
  gaps: TopicGap[];
  nameOf: (category: TopicGap["category"]) => string;
  percent: (v: number) => string;
  points: (v: number) => string;
  hrefOf: (category: TopicGap["category"]) => string;
  marketLabel: string;
  noMarket: string;
  countLabel: (n: number) => string;
}) {
  // Насыщенность растёт к худшему разрыву, а не к большой доле: красят то,
  // где мы отстаём от рынка.
  const worst = Math.max(...gaps.map((g) => g.gap ?? 0), 0.01);
  return (
    <ul className="flex flex-col gap-1.5">
      {gaps.map((gap, i) => {
        const strength = gap.gap && gap.gap > 0 ? Math.round((gap.gap / worst) * 100) : 0;
        return (
          <li key={gap.category} style={{ "--i": Math.min(i, 8) } as CSSProperties} className="rv">
            <Link
              href={hrefOf(gap.category)}
              className="pr flex items-center gap-3 rounded-[10px] px-2 py-2 transition-colors hover:bg-surface-soft"
            >
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{nameOf(gap.category)}</span>
              <span className="hidden shrink-0 text-xs text-ink-faint tabular-nums sm:block">{countLabel(gap.count)}</span>
              <span
                className={`w-12 shrink-0 rounded-[9px] py-1.5 text-center text-[13px] font-semibold tabular-nums sm:w-14 ${
                  strength >= 50
                    ? "bg-warn-soft text-warn ring-1 ring-warn"
                    : strength > 0
                      ? "bg-warn-soft text-foreground"
                      : "bg-surface-soft text-foreground"
                }`}
              >
                {percent(gap.own)}
              </span>
              <span className="flex w-[6.5rem] shrink-0 flex-col items-end whitespace-nowrap text-xs font-semibold text-ink-soft tabular-nums sm:w-[8.5rem] sm:flex-row sm:justify-end sm:gap-1.5">
                {gap.market === null ? (
                  noMarket
                ) : (
                  <>
                    <span>
                      {marketLabel} {percent(gap.market)}
                    </span>
                    <span className={`font-semibold ${gap.gap && gap.gap > 0 ? "text-danger" : "text-ok"}`}>
                      {points(gap.gap ?? 0)}
                    </span>
                  </>
                )}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Состав доли одной слимовой полосой: по делу — орхидеей, уточнения серым,
 * отписки тёплым, просьбы прислать документы — красным.
 */
export function ShareBar({
  parts,
  title,
}: {
  parts: { key: string; value: number; color: string }[];
  title: string;
}) {
  const total = parts.reduce((sum, p) => sum + p.value, 0);
  if (!total) return null;
  return (
    <div
      className="mt-1.5 flex h-[3px] w-full overflow-hidden rounded-full bg-surface-soft"
      title={title}
      aria-hidden
    >
      {parts
        .filter((p) => p.value > 0)
        .map((p) => (
          <span
            key={p.key}
            className="h-full"
            style={{
              width: `${(p.value / total) * 100}%`,
              backgroundColor: p.color,
            }}
          />
        ))}
    </div>
  );
}

/** Всплеск: кластер «у меня тоже». Идёт — тёплой точкой, закрыт — серой. */
export function SpikeRow({
  topic,
  when,
  counts,
  live,
  liveLabel,
  href,
}: {
  topic: string;
  when: string;
  counts: string;
  live: boolean;
  liveLabel: string;
  href: string;
}) {
  return (
    <Link
      href={href}
      className="pr flex items-start gap-3 rounded-[10px] px-2 py-2.5 transition-colors hover:bg-surface-soft"
    >
      <span
        aria-hidden
        className={`mt-1.5 size-2 shrink-0 rounded-full ${live ? "bg-danger" : "bg-ink-faint"}`}
      />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">{topic}</span>
          {live ? (
            <span className="rounded-full bg-danger-soft px-2 py-0.5 text-[11px] font-semibold text-danger">
              {liveLabel}
            </span>
          ) : null}
        </span>
        <span className="text-xs text-ink-soft tabular-nums">{counts}</span>
      </span>
      <span className="shrink-0 text-xs text-ink-faint tabular-nums">{when}</span>
    </Link>
  );
}

/**
 * Доля негатива по неделям парными столбиками: рынок серым, мы — градиентом
 * орхидеи. Столбики вырастают снизу при появлении (класс grow-y, см. globals.css).
 * Нет своего значения в точке — рисуем только рынок, пустоту не додумываем.
 */
export function WeeklyBars({
  points,
  titleOf,
  labelOf,
  ownLabel,
  marketLabel,
  bucketLabel,
}: {
  points: { from: string; to: string; own: number | null; market: number | null }[];
  titleOf: (point: { from: string; to: string; own: number | null; market: number | null }) => string;
  labelOf: (date: string) => string;
  ownLabel: string | null;
  marketLabel: string;
  bucketLabel: string;
}) {
  const top = Math.max(...points.flatMap((p) => [p.own ?? 0, p.market ?? 0]), 0.02) * 1.1;
  const h = (v: number | null) => `${v === null ? 0 : Math.max(3, Math.round((v / top) * 100))}%`;
  const first = points[0];
  const last = points[points.length - 1];
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex h-40 items-end gap-1.5 sm:gap-2" role="img" aria-label={first && last ? `${labelOf(first.from)} — ${labelOf(last.to)}` : ""}>
        {points.map((p, i) => (
          <div key={p.from} className="flex h-full min-w-0 flex-1 items-end gap-[3px]" title={titleOf(p)}>
            {p.market !== null ? (
              <i
                className="grow-y block flex-1 rounded-t-[5px] rounded-b-[2px] bg-line-strong"
                style={{ height: h(p.market), "--i": i } as CSSProperties}
              />
            ) : null}
            {ownLabel !== null ? (
              <i
                className="grow-y block flex-1 rounded-t-[5px] rounded-b-[2px]"
                style={
                  {
                    height: h(p.own),
                    background: "var(--grad)",
                    opacity: p.own === null ? 0 : 1,
                    "--i": i,
                  } as CSSProperties
                }
              />
            ) : null}
          </div>
        ))}
      </div>
      <div className="flex items-baseline justify-between text-xs text-ink-faint tabular-nums">
        <span>{first ? labelOf(first.from) : ""}</span>
        <span>{last ? labelOf(last.to) : ""}</span>
      </div>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-faint">
        {ownLabel !== null ? (
          <span className="flex items-center gap-1.5">
            <i aria-hidden className="size-2 rounded-[2px]" style={{ background: "var(--grad)" }} />
            {ownLabel}
          </span>
        ) : null}
        <span className="flex items-center gap-1.5">
          <i aria-hidden className="size-2 rounded-[2px] bg-line-strong" />
          {marketLabel}
        </span>
        <span className="ml-auto">{bucketLabel}</span>
      </p>
    </div>
  );
}

/**
 * Теплокарта «тема × компания»: доля негативных отзывов по теме от всех
 * отзывов компании. Насыщенность тёплого цвета — от худшей ячейки карты;
 * наша колонка обведена. Ячейка ведёт к цитатам на странице конкурентов.
 */
export function HeatGrid({
  banks,
  you,
  youLabel,
  rows,
  titleOf,
  hrefOf,
}: {
  banks: string[];
  /** Наша колонка; null — нас в карте нет (рынок целиком). */
  you: string | null;
  youLabel: string;
  rows: { category: string; label: string; cells: { bankName: string; share: number; count: number }[] }[];
  titleOf: (bankName: string, label: string, share: number, count: number) => string;
  hrefOf: (bankName: string, category: string) => string;
}) {
  const top = Math.max(...rows.flatMap((r) => r.cells.map((c) => c.share)), 0.0001);
  return (
    <div
      className="grid items-center gap-1 text-[11.5px]"
      style={{ gridTemplateColumns: `minmax(5.5rem, 8rem) repeat(${banks.length}, minmax(0, 1fr))` }}
    >
      <span />
      {banks.map((bank) => (
        <span
          key={bank}
          title={bank}
          className={`truncate px-0.5 text-center font-semibold ${bank === you ? "text-accent" : "text-ink-soft"}`}
        >
          {bank === you ? youLabel : bank}
        </span>
      ))}
      {rows.map((row, ri) => (
        <Fragment key={row.category}>
          <span className="truncate pr-1 text-xs font-semibold text-ink-soft" title={row.label}>
            {row.label}
          </span>
          {row.cells.map((cell, ci) => {
            const v = cell.share / top;
            return (
              <Link
                key={cell.bankName}
                href={hrefOf(cell.bankName, row.category)}
                title={titleOf(cell.bankName, row.label, cell.share, cell.count)}
                className={`pop block h-[26px] rounded-[6px] transition-transform hover:scale-[1.06] ${
                  cell.bankName === you ? "ring-1 ring-accent/60 ring-inset" : ""
                }`}
                style={
                  {
                    background: `color-mix(in srgb, var(--warn) ${Math.round(8 + v * 72)}%, transparent)`,
                    "--i": Math.min(ri * 6 + ci, 40),
                  } as CSSProperties
                }
              />
            );
          })}
        </Fragment>
      ))}
    </div>
  );
}
