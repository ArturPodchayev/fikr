import type { CSSProperties } from "react";
import type { MonthPoint } from "@/server/cabinet/market-metrics";

/**
 * Графики блока «Конкуренты». Только SVG и классы анимаций из globals.css:
 * свой банк — орхидея, остальные приглушены. Подписи чужих точек —
 * системным тултипом <title>, без своих попапов и скриптов.
 */

export interface ScatterPoint {
  bankName: string;
  rating: number;
  negative: number;
  reviews: number;
  own: boolean;
}

const W = 340;
const H = 220;
const PAD = { left: 38, right: 12, top: 12, bottom: 28 };

/** Диаграмма «средняя оценка × доля негатива». Размер точки — число отзывов. */
export function RatingScatter({
  points,
  axisRating,
  axisNegative,
  youLabel,
}: {
  points: ScatterPoint[];
  axisRating: string;
  axisNegative: string;
  youLabel: string;
}) {
  const ratings = points.map((p) => p.rating);
  const minRating = Math.min(Math.floor(Math.min(...ratings) * 2) / 2, 4.5);
  const maxNegative = Math.max(0.1, Math.ceil(Math.max(...points.map((p) => p.negative)) * 10) / 10);
  const maxReviews = Math.max(...points.map((p) => p.reviews));

  const x = (rating: number) =>
    PAD.left + ((rating - minRating) / (5 - minRating)) * (W - PAD.left - PAD.right);
  const y = (share: number) => PAD.top + (1 - share / maxNegative) * (H - PAD.top - PAD.bottom);
  const r = (reviews: number) => 4 + Math.sqrt(reviews / maxReviews) * 10;

  const xTicks = [minRating, (minRating + 5) / 2, 5];
  const yTicks = [0, maxNegative / 2, maxNegative];

  return (
    <figure className="flex flex-col gap-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={axisRating}>
        {yTicks.map((tick) => (
          <g key={tick}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(tick)} y2={y(tick)} stroke="var(--line)" />
            <text x={PAD.left - 6} y={y(tick) + 4} textAnchor="end" className="fill-ink-faint text-[10px] font-semibold">
              {Math.round(tick * 100)}%
            </text>
          </g>
        ))}
        {xTicks.map((tick) => (
          <text key={tick} x={x(tick)} y={H - 10} textAnchor="middle" className="fill-ink-faint text-[10px] font-semibold">
            {tick.toFixed(1)}
          </text>
        ))}
        {points
          .filter((p) => !p.own)
          .map((p, i) => (
            <circle
              key={p.bankName}
              className="gy transition-opacity hover:opacity-80"
              style={{ transformOrigin: "center", animationDelay: `${i * 30}ms`, opacity: 0.32 } as CSSProperties}
              cx={x(p.rating)}
              cy={y(p.negative)}
              r={r(p.reviews)}
              fill="var(--ink-faint)"
            >
              <title>{`${p.bankName}: ${p.rating.toFixed(2)} / ${Math.round(p.negative * 100)}%`}</title>
            </circle>
          ))}
        {points
          .filter((p) => p.own)
          .map((p) => (
            <g key={p.bankName}>
              <circle
                cx={x(p.rating)}
                cy={y(p.negative)}
                r={r(p.reviews) + 5}
                fill="none"
                stroke="var(--brand)"
                strokeWidth="1.5"
                opacity="0.4"
              />
              <circle cx={x(p.rating)} cy={y(p.negative)} r={r(p.reviews)} fill="var(--brand)">
                <title>{`${p.bankName}: ${p.rating.toFixed(2)} / ${Math.round(p.negative * 100)}%`}</title>
              </circle>
              <text
                x={x(p.rating)}
                y={y(p.negative) - r(p.reviews) - 9}
                textAnchor="middle"
                className="fill-brand text-[11px] font-extrabold"
              >
                {youLabel}
              </text>
            </g>
          ))}
      </svg>
      <figcaption className="flex justify-between text-[11px] font-semibold text-ink-faint">
        <span>{axisNegative}</span>
        <span>{axisRating}</span>
      </figcaption>
    </figure>
  );
}

export interface PairedRow {
  key: string;
  name: string;
  own: number;
  market: number;
  ownCount: number;
}

/** Профиль жалоб: ваша доля темы против рыночной, парой горизонтальных полос. */
export function PairedBars({
  rows,
  youLabel,
  marketLabel,
}: {
  rows: PairedRow[];
  youLabel: string;
  marketLabel: string;
}) {
  const max = Math.max(...rows.flatMap((r) => [r.own, r.market]), 0.1);
  const width = (v: number) => `${Math.round((v / max) * 100)}%`;
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-3">
        {rows.map((row, i) => (
          <li key={row.key} style={{ "--i": Math.min(i, 8) } as CSSProperties} className="rv st flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-3 text-[13px]">
              <span className="font-bold leading-snug">{row.name}</span>
              <span className="shrink-0 font-bold tabular-nums">
                <span className="text-brand">{Math.round(row.own * 100)}%</span>
                <span className="text-ink-faint"> / {Math.round(row.market * 100)}%</span>
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <div className="h-2.5 overflow-hidden rounded-full bg-surface-soft">
                <div className="grow h-full rounded-full bg-brand" style={{ width: width(row.own) }} />
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-surface-soft">
                <div
                  className="grow h-full rounded-full bg-ink-faint opacity-40"
                  style={{ width: width(row.market) }}
                />
              </div>
            </div>
          </li>
        ))}
      </ul>
      <Legend youLabel={youLabel} marketLabel={marketLabel} />
    </div>
  );
}

export function Legend({ youLabel, marketLabel }: { youLabel: string; marketLabel: string }) {
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-semibold text-ink-faint">
      <span className="flex items-center gap-1.5">
        <span aria-hidden className="size-2.5 rounded-full bg-brand" />
        {youLabel}
      </span>
      <span className="flex items-center gap-1.5">
        <span aria-hidden className="size-2.5 rounded-full bg-ink-faint opacity-40" />
        {marketLabel}
      </span>
    </p>
  );
}

/** Доля негатива по месяцам: вы и рынок. Линии дорисовываются от начала. */
export function MonthLines({
  months,
  youLabel,
  marketLabel,
  labelOf,
}: {
  months: MonthPoint[];
  youLabel: string;
  marketLabel: string;
  labelOf: (month: string) => string;
}) {
  const values = months.flatMap((m) => [m.market, ...(m.own === null ? [] : [m.own])]);
  const max = Math.max(0.2, Math.ceil(Math.max(...values, 0) * 10) / 10);
  const x = (i: number) =>
    PAD.left + (months.length > 1 ? (i / (months.length - 1)) * (W - PAD.left - PAD.right) : 0);
  const y = (share: number) => PAD.top + (1 - share / max) * (H - PAD.top - PAD.bottom);

  const line = (pick: (m: MonthPoint) => number | null) => {
    const pts = months
      .map((m, i) => ({ i, value: pick(m) }))
      .filter((p): p is { i: number; value: number } => p.value !== null);
    let length = 0;
    for (let k = 1; k < pts.length; k++) {
      length += Math.hypot(x(pts[k].i) - x(pts[k - 1].i), y(pts[k].value) - y(pts[k - 1].value));
    }
    return { d: pts.map((p, k) => `${k ? "L" : "M"}${x(p.i)} ${y(p.value)}`).join(" "), length, pts };
  };

  const own = line((m) => m.own);
  const market = line((m) => m.market);
  const ticks = [0, max / 2, max];

  return (
    <figure className="flex flex-col gap-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={youLabel}>
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(tick)} y2={y(tick)} stroke="var(--line)" />
            <text x={PAD.left - 6} y={y(tick) + 4} textAnchor="end" className="fill-ink-faint text-[10px] font-semibold">
              {Math.round(tick * 100)}%
            </text>
          </g>
        ))}
        {months.map((m, i) =>
          i % 2 === 0 ? (
            <text key={m.month} x={x(i)} y={H - 10} textAnchor="middle" className="fill-ink-faint text-[10px] font-semibold">
              {labelOf(m.month)}
            </text>
          ) : null,
        )}
        <path
          className="dr"
          style={{ "--len": market.length, animationDuration: "1.1s" } as CSSProperties}
          d={market.d}
          fill="none"
          stroke="var(--ink-faint)"
          strokeWidth="2"
          strokeOpacity="0.45"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          className="dr"
          style={{ "--len": own.length, animationDuration: "1.1s" } as CSSProperties}
          d={own.d}
          fill="none"
          stroke="var(--brand)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {own.pts.map((p) => (
          <circle key={p.i} cx={x(p.i)} cy={y(p.value)} r="3" fill="var(--brand)">
            <title>{`${labelOf(months[p.i].month)}: ${Math.round(p.value * 100)}%`}</title>
          </circle>
        ))}
      </svg>
      <figcaption>
        <Legend youLabel={youLabel} marketLabel={marketLabel} />
      </figcaption>
    </figure>
  );
}

/** Три полосы: вы, медиана рынка, лучший банк. */
export function AnsweredBars({
  rows,
}: {
  rows: { key: string; label: string; value: number | null; own?: boolean }[];
}) {
  const max = Math.max(...rows.map((r) => r.value ?? 0), 0.1);
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((row, i) => (
        <li key={row.key} style={{ "--i": i } as CSSProperties} className="rv st flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-3 text-[13px]">
            <span className={`leading-snug ${row.own ? "font-extrabold text-brand" : "font-bold text-ink-soft"}`}>
              {row.label}
            </span>
            <span className="shrink-0 font-extrabold tabular-nums">
              {row.value === null ? "—" : `${Math.round(row.value * 100)}%`}
            </span>
          </div>
          <div className="h-3 overflow-hidden rounded-full bg-surface-soft">
            <div
              className={`grow h-full rounded-full ${row.own ? "bg-brand" : "bg-ink-faint opacity-40"}`}
              style={{ width: `${Math.round(((row.value ?? 0) / max) * 100)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
