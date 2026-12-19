import type { CSSProperties, ReactNode } from "react";
import { CountUp } from "@/components/motion";
import type { AchievementKey, Trend } from "@/server/cabinet/metrics";

/**
 * Плитки дашборда: плоско, без градиентов и глянца. Цвет несёт только смысл —
 * орхидея на главной плитке и в акцентах, зелёный/красный только в трендах.
 */

/** Куда «хорошо»: для времени ответа и повторных жалоб хорошо вниз. */
export type GoodWhen = "up" | "down";

export function TrendBadge({
  trend,
  text,
  goodWhen = "up",
  onBrand = false,
}: {
  trend: Trend | null;
  text: string;
  goodWhen?: GoodWhen;
  onBrand?: boolean;
}) {
  if (!trend || trend.direction === "flat") return null;
  const good = trend.direction === goodWhen;
  const tone = onBrand
    ? "bg-white/15 text-white"
    : good
      ? "bg-emerald-100 text-emerald-600"
      : "bg-red-50 text-red-700";
  return (
    <span className={`rounded-full px-2 py-1 text-xs font-bold tabular-nums ${tone}`}>{text}</span>
  );
}

export function KpiCard({
  label,
  value,
  hint,
  badge,
  accent = false,
  dim = false,
  index = 0,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  badge?: ReactNode;
  accent?: boolean;
  /** Значения нет (мало данных): пишем спокойно, не крупной цифрой. */
  dim?: boolean;
  /** Место в ряду — задаёт задержку каскада. */
  index?: number;
}) {
  return (
    <section
      style={{ "--i": index } as CSSProperties}
      className={`rz st lift flex min-w-0 flex-col gap-2 rounded-3xl p-5 ${
        accent ? "bg-brand text-white" : "bg-surface text-foreground shadow-card"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <h2
          className={`text-[13px] font-bold leading-snug ${accent ? "text-white/85" : "text-ink-soft"}`}
        >
          {label}
        </h2>
        {badge}
      </div>
      <p
        className={
          dim
            ? `mt-1 text-base font-bold leading-snug ${accent ? "text-white/80" : "text-ink-faint"}`
            : `tabular-nums font-extrabold tracking-[-0.04em] ${
                accent ? "text-[44px] leading-[1]" : "text-[32px] leading-[1.05]"
              }`
        }
      >
        {value}
      </p>
      {hint ? (
        <p className={`text-xs leading-snug ${accent ? "text-white/75" : "text-ink-faint"}`}>{hint}</p>
      ) : null}
    </section>
  );
}

export interface TopicBarView {
  key: string;
  name: string;
  count: number;
  trend: Trend | null;
  trendText: string | null;
}

export function TopicBars({ topics, empty }: { topics: TopicBarView[]; empty: string }) {
  if (!topics.length) return <p className="py-8 text-center text-sm text-ink-soft">{empty}</p>;
  const max = Math.max(...topics.map((t) => t.count), 1);
  const trend = (t: TopicBarView) =>
    t.trend && t.trendText && t.trend.direction !== "flat" ? (
      <span
        className={`text-xs font-bold tabular-nums ${
          t.trend.direction === "up" ? "text-danger" : "text-emerald-600"
        }`}
      >
        {t.trend.direction === "up" ? "▲" : "▼"} {t.trendText}
      </span>
    ) : null;

  // Два столбика по единице выглядят как график, но ничего не сравнивают: пишем списком.
  if (max < 3) {
    return (
      <ul className="flex flex-col divide-y divide-line">
        {topics.map((t) => (
          <li key={t.key} className="flex items-center gap-3 py-2 text-sm">
            <span className="min-w-0 flex-1 font-semibold">{t.name}</span>
            {trend(t)}
            <span className="w-6 text-right font-extrabold tabular-nums">{t.count}</span>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <ul className="flex flex-1 items-end gap-4 pt-2 sm:gap-6">
      {topics.map((t, i) => (
        <li key={t.key} className="flex min-w-0 flex-1 flex-col items-center gap-2">
          <span className="text-lg font-extrabold tabular-nums">{t.count}</span>
          <span
            className="gy w-full rounded-t-xl bg-brand"
            style={{
              height: `${44 + Math.round((t.count / max) * 76)}px`,
              animationDelay: `${i * 80}ms`,
            }}
          />
          <span className="w-full border-t border-line pt-2 text-center text-xs font-semibold leading-snug">
            {t.name}
          </span>
          {trend(t)}
        </li>
      ))}
    </ul>
  );
}

/** Кольцо места в отрасли: заполнено тем сильнее, чем выше место. */
export function RankDonut({
  place,
  total,
  label,
  locale,
}: {
  place: number;
  total: number;
  label: string;
  locale: string;
}) {
  const share = total > 1 ? (total - place) / (total - 1) : 1;
  const r = 52;
  const circumference = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 128 128" className="size-[150px]" role="img" aria-label={`${place} / ${total}`}>
      <circle cx="64" cy="64" r={r} fill="none" stroke="var(--brand-soft)" strokeWidth="16" />
      <circle
        className="ring"
        cx="64"
        cy="64"
        r={r}
        fill="none"
        stroke="var(--brand)"
        strokeWidth="16"
        strokeLinecap="round"
        transform="rotate(-90 64 64)"
        style={
          {
            "--len": circumference,
            "--off": circumference * (1 - share),
          } as CSSProperties
        }
      />
      <text
        x="64"
        y="60"
        textAnchor="middle"
        className="fill-foreground text-[30px] font-extrabold"
        style={{ fontVariantNumeric: "tabular-nums" }}
      >
        #
        <CountUp as="tspan" value={place} text={String(place)} locale={locale} />
      </text>
      <text x="64" y="82" textAnchor="middle" className="fill-ink-faint text-[12px] font-semibold">
        {label}
      </text>
    </svg>
  );
}

/** Значок уровня: плоский щит, без 3D и бликов. */
export function LevelShield({ step, className }: { step: number; className?: string }) {
  return (
    <svg viewBox="0 0 40 46" aria-hidden className={className}>
      <path
        d="M20 2 4 7.5v15.3C4 32.6 10.6 40.8 20 44c9.4-3.2 16-11.4 16-21.2V7.5L20 2Z"
        fill="var(--brand-soft)"
        stroke="var(--brand)"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {Array.from({ length: step }).map((_, i) => (
        <circle key={i} cx={20 + (i - (step - 1) / 2) * 8} cy="23" r="3" fill="var(--brand)" />
      ))}
    </svg>
  );
}

export function ProgressBar({ value }: { value: number }) {
  return (
    <div className="h-2.5 w-full overflow-hidden rounded-full bg-brand-soft">
      <div
        className="grow h-full rounded-full bg-brand"
        style={{ width: `${Math.round(Math.min(1, Math.max(0, value)) * 100)}%` }}
      />
    </div>
  );
}

const ACHIEVEMENT_PATHS: Record<AchievementKey, ReactNode> = {
  first_reply: <path d="M18 7H6a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h2v3l3.6-3H18a1 1 0 0 0 1-1V8a1 1 0 0 0-1-1Z" />,
  hour_hero: (
    <>
      <circle cx="12" cy="12" r="7.5" />
      <path d="M12 8v4.2l2.6 1.6" />
    </>
  ),
  keeps_word: (
    <>
      <path d="M5 7.5h9l5 4.5-5 4.5H5z" />
      <path d="M8.5 12h4" />
    </>
  ),
  zero_old: (
    <>
      <circle cx="12" cy="12" r="7.5" />
      <path d="m8.8 12.2 2.2 2.2 4.2-4.4" />
    </>
  ),
};

export function AchievementBadge({
  achievement,
  className,
}: {
  achievement: AchievementKey;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
    >
      {ACHIEVEMENT_PATHS[achievement]}
    </svg>
  );
}
