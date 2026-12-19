import type { CSSProperties, ReactNode } from "react";
import { CountUp } from "@/components/motion";
import { Link } from "@/i18n/navigation";
import type { HeatRow, MarketAlert } from "@/server/cabinet/market-metrics";

/**
 * Блоки «Конкурентов»: чипы фильтров, плитки, тепловая карта, алерты, цитаты.
 * Плоско, без градиентов; цвет несёт только смысл — орхидея для нас и для
 * насыщенности в карте, красный только там, где речь о негативе.
 */

export interface ChipOption {
  key: string;
  label: string;
  href?: string;
  /** Выбран: залит орхидеей. */
  active?: boolean;
  /** Выключен пользователем: обводка остаётся, заливки нет. */
  muted?: boolean;
  /** Это мы: обводка орхидеей, не кликается. */
  own?: boolean;
}

export function ChipRow({ chips, index = 0 }: { chips: ChipOption[]; index?: number }) {
  return (
    <ul
      style={{ "--i": index } as CSSProperties}
      className="rz st flex flex-wrap items-center gap-1.5"
      role="list"
    >
      {chips.map((chip) => {
        const className = chip.own
          ? "border-brand bg-surface font-extrabold text-brand"
          : chip.active
            ? "border-transparent bg-brand font-bold text-white"
            : chip.muted
              ? "border-line bg-surface font-semibold text-ink-faint line-through decoration-1"
              : "border-line bg-surface font-semibold text-ink-soft hover:text-foreground";
        return (
          <li key={chip.key}>
            {chip.href ? (
              <Link
                href={chip.href}
                aria-current={chip.active ? "true" : undefined}
                className={`pr block rounded-full border px-3.5 py-1.5 text-sm transition-colors ${className}`}
              >
                {chip.label}
              </Link>
            ) : (
              <span className={`block rounded-full border px-3.5 py-1.5 text-sm ${className}`}>
                {chip.label}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Плитка блока 1: крупная доля и одна строка сравнения под ней. */
export function MarketTileCard({
  label,
  value,
  compare,
  index,
  locale,
  count,
}: {
  label: string;
  value: string | null;
  compare: ReactNode;
  index: number;
  locale: string;
  /** Число для счётчика: null — анимировать нечего. */
  count: number | null;
}) {
  return (
    <section
      style={{ "--i": index } as CSSProperties}
      className="rz st lift flex min-w-0 flex-col gap-1 rounded-2xl bg-surface-soft p-4"
    >
      <h3 className="text-[13px] font-bold leading-snug text-ink-soft">{label}</h3>
      <p className="tabular-nums text-[32px] font-extrabold leading-[1.05] tracking-[-0.04em]">
        {value === null ? <span className="text-base text-ink-faint">—</span> : null}
        {value !== null && count !== null ? (
          <CountUp value={count} text={value} locale={locale} />
        ) : (
          value
        )}
      </p>
      <p className="text-xs leading-snug text-ink-faint">{compare}</p>
    </section>
  );
}

/**
 * Тепловая карта «тема × компания». Ячейка — доля негативных отзывов компании
 * по теме от всех её отзывов; насыщенность относительна максимуму карты.
 */
export function HeatMap({
  rows,
  banks,
  ownBank,
  nameOf,
  labelOf,
  hrefOf,
  selected,
  headTopic,
  cellTitle,
}: {
  rows: HeatRow[];
  banks: string[];
  ownBank: string;
  nameOf: (category: HeatRow["category"]) => string;
  labelOf: (share: number) => string;
  hrefOf: (bankName: string, category: HeatRow["category"]) => string;
  selected: { bankName: string; category: string } | null;
  headTopic: string;
  cellTitle: (bank: string, topic: string, count: number) => string;
}) {
  const max = Math.max(...rows.flatMap((r) => r.cells.map((c) => c.share)), 0.01);
  return (
    <div className="-mx-1 overflow-x-auto px-1">
      <table className="w-full min-w-[420px] border-separate border-spacing-x-1.5 border-spacing-y-1.5 text-sm">
        <thead>
          <tr>
            <th className="w-[34%] px-1 text-left text-[13px] font-bold text-ink-faint">{headTopic}</th>
            {banks.map((bank) => (
              <th
                key={bank}
                className={`px-1 text-center text-[13px] leading-snug ${
                  bank === ownBank ? "font-extrabold text-brand" : "font-semibold text-ink-soft"
                }`}
              >
                {bank}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={row.category} style={{ "--i": Math.min(i, 8) } as CSSProperties} className="rv st">
              <th scope="row" className="px-1 text-left text-[13px] font-bold leading-snug">
                {nameOf(row.category)}
              </th>
              {banks.map((bank) => {
                const cell = row.cells.find((c) => c.bankName === bank);
                const share = cell?.share ?? 0;
                const strength = Math.round((share / max) * 100);
                const dark = strength >= 55;
                const active = selected?.bankName === bank && selected.category === row.category;
                return (
                  <td key={bank} className="p-0">
                    <Link
                      href={hrefOf(bank, row.category)}
                      title={cellTitle(bank, nameOf(row.category), cell?.count ?? 0)}
                      aria-current={active ? "true" : undefined}
                      className={`pr block rounded-xl px-2 py-2.5 text-center text-[13px] font-bold tabular-nums transition-[outline-color] ${
                        dark ? "text-white" : "text-foreground"
                      } ${active ? "outline outline-2 outline-offset-1 outline-brand-strong" : "outline outline-2 outline-transparent"}`}
                      style={{
                        backgroundColor: `color-mix(in oklab, var(--brand) ${Math.max(6, strength)}%, var(--surface-soft))`,
                      }}
                    >
                      {labelOf(share)}
                    </Link>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Алерты: точка-маркер, строка-заголовок и пояснение под ней. */
export function AlertList({
  alerts,
  titleOf,
  detailOf,
  dateOf,
  empty,
}: {
  alerts: MarketAlert[];
  titleOf: (alert: MarketAlert) => string;
  detailOf: (alert: MarketAlert) => string;
  dateOf: (week: string) => string;
  empty: string;
}) {
  if (!alerts.length) return <p className="py-6 text-sm text-ink-faint">{empty}</p>;
  return (
    <ul className="flex flex-col divide-y divide-line">
      {alerts.map((alert, i) => (
        <li
          key={`${alert.kind}-${alert.bankName}-${alert.week}`}
          style={{ "--i": Math.min(i, 8) } as CSSProperties}
          className="rv st flex gap-3 py-3 first:pt-0 last:pb-0"
        >
          <span
            aria-hidden
            className={`mt-1.5 size-2.5 shrink-0 rounded-full ${
              alert.kind === "negative_spike" ? "bg-danger" : "bg-brand"
            }`}
          />
          <span className="flex min-w-0 flex-col leading-snug">
            <span className="text-sm font-bold">
              {alert.bankName}, {dateOf(alert.week)}: {titleOf(alert)}
            </span>
            <span className="text-xs text-ink-soft">{detailOf(alert)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function QuoteList({
  quotes,
  empty,
  openLabel,
  dateOf,
}: {
  quotes: {
    text: string;
    rating: number | null;
    bankName: string;
    reviewedOn: string;
    url: string | null;
    source: string;
  }[];
  empty: string;
  openLabel: string;
  dateOf: (date: string) => string;
}) {
  if (!quotes.length) return <p className="py-6 text-sm text-ink-faint">{empty}</p>;
  return (
    <ul className="flex flex-col divide-y divide-line">
      {quotes.map((quote, i) => (
        <li
          key={`${quote.bankName}-${quote.reviewedOn}-${i}`}
          style={{ "--i": Math.min(i, 8) } as CSSProperties}
          className="rv st flex flex-col gap-1 py-3 first:pt-0 last:pb-0"
        >
          <p className="text-sm leading-snug">«{quote.text}»</p>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-faint">
            <span className="font-semibold text-ink-soft">{quote.bankName}</span>
            {quote.rating ? <span className="tabular-nums">{quote.rating}★</span> : null}
            <span>{dateOf(quote.reviewedOn)}</span>
            <span>·</span>
            <span>{quote.source}</span>
            {quote.url ? (
              <a
                href={quote.url}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="pr font-bold text-brand hover:underline"
              >
                {openLabel}
              </a>
            ) : null}
          </p>
        </li>
      ))}
    </ul>
  );
}

/**
 * Упоминания платёжных систем: своих упоминаний единицы, поэтому показываем
 * штуки, а процент — только рыночный, где база большая.
 */
export function CardSystemList({
  systems,
  nameOf,
  themeOf,
  countLabel,
  negativeLabel,
  themeLabel,
  marketLabel,
  shareOf,
}: {
  systems: {
    system: string;
    mentions: number;
    negatives: number;
    topTheme: string | null;
    marketNegativeShare: number | null;
  }[];
  nameOf: (system: string) => string;
  themeOf: (theme: string) => string;
  countLabel: (n: number) => string;
  negativeLabel: (n: number) => string;
  themeLabel: (theme: string) => string;
  marketLabel: (value: string) => string;
  shareOf: (share: number) => string;
}) {
  return (
    <ul className="grid gap-3 sm:grid-cols-3">
      {systems.map((row, i) => (
        <li
          key={row.system}
          style={{ "--i": i } as CSSProperties}
          className="rv st flex flex-col gap-1 rounded-2xl bg-surface-soft p-4"
        >
          <p className="text-sm font-extrabold tracking-[-0.02em]">{nameOf(row.system)}</p>
          <p className="text-2xl font-extrabold tabular-nums tracking-[-0.03em]">
            {countLabel(row.mentions)}
          </p>
          <p className="text-xs text-ink-soft">{negativeLabel(row.negatives)}</p>
          {row.topTheme ? (
            <p className="text-xs text-ink-soft">{themeLabel(themeOf(row.topTheme))}</p>
          ) : null}
          {row.marketNegativeShare !== null ? (
            <p className="mt-auto pt-1 text-xs text-ink-faint">
              {marketLabel(shareOf(row.marketNegativeShare))}
            </p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
