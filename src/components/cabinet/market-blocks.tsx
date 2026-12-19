import type { CSSProperties, ReactNode } from "react";
import { CountUp } from "@/components/motion";
import { Link } from "@/i18n/navigation";
import type { HeatRow, MarketAlert } from "@/server/cabinet/market-metrics";

/**
 * Блоки «Конкурентов»: чипы фильтров, плитки, тепловая карта, алерты, цитаты.
 * Плоско, без градиентов; цвет несёт только смысл — орхидея для нас и для
 * насыщенности в карте, красный только там, где речь о негативе.
 */

export interface MenuOption {
  key: string;
  label: string;
  href: string;
  /** Выбран: галочка слева. */
  on?: boolean;
}

/**
 * Фильтр-выпадашка. Внутри — ссылки, а не поля формы: состояние живёт в адресе,
 * ссылкой можно поделиться, и всё работает без скриптов.
 */
export function FilterMenu({
  label,
  value,
  options,
  multiple = false,
}: {
  label: string;
  value: string;
  options: MenuOption[];
  /** Несколько значений разом (банки): отмеченные показываем галочкой. */
  multiple?: boolean;
}) {
  return (
    <details className="relative min-w-0">
      <summary className="pr flex h-10 cursor-pointer items-center gap-2 rounded-2xl border border-line bg-surface px-3.5 text-sm transition-colors hover:border-brand">
        <span className="font-semibold text-ink-soft">{label}</span>
        <span className="truncate font-bold">{value}</span>
        <svg viewBox="0 0 24 24" aria-hidden className="size-4 shrink-0 text-ink-soft" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      <ul className="absolute left-0 top-12 z-30 flex max-h-[22rem] w-64 flex-col gap-0.5 overflow-y-auto rounded-2xl bg-surface p-2 shadow-raised">
        {options.map((option) => (
          <li key={option.key}>
            <Link
              href={option.href}
              aria-current={option.on && !multiple ? "true" : undefined}
              className={`pr flex min-h-10 items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm transition-colors hover:bg-surface-soft ${
                option.on ? "font-bold text-foreground" : "font-semibold text-ink-soft"
              }`}
            >
              <span
                aria-hidden
                className={`grid size-4 shrink-0 place-items-center border ${
                  multiple ? "rounded-[5px]" : "rounded-full"
                } ${option.on ? "border-brand bg-brand text-white" : "border-line"}`}
              >
                {option.on ? (
                  <svg viewBox="0 0 16 16" className="size-3" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
                    <path d="m3.5 8.5 3 3 6-7" />
                  </svg>
                ) : null}
              </span>
              <span className="min-w-0 flex-1">{option.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </details>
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
                  bank === ownBank ? "font-extrabold text-accent" : "font-semibold text-ink-soft"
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
                // Нормируем внутри темы: иначе наша худшая тема выглядит бледной
                // рядом с чужим выбросом по другой теме.
                const rowMax = Math.max(...row.cells.map((c) => c.share), 0.01);
                const strength = Math.round((share / rowMax) * 100);
                // Белый текст держит 4.5:1 только на тёмных ступенях смешивания.
                const dark = strength >= 75;
                const active = selected?.bankName === bank && selected.category === row.category;
                return (
                  <td key={bank} className="p-0">
                    <Link
                      href={hrefOf(bank, row.category)}
                      title={cellTitle(bank, nameOf(row.category), cell?.count ?? 0)}
                      aria-current={active ? "true" : undefined}
                      className={`pr block rounded-xl px-2 py-2.5 text-center text-[13px] font-bold tabular-nums transition-[outline-color] ${
                        dark ? "text-white" : "text-foreground"
                      } ${active ? "outline outline-2 outline-offset-2 outline-foreground" : "outline outline-2 outline-transparent"}`}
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
                className="pr -my-1.5 inline-block py-1.5 font-bold text-accent hover:underline"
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
