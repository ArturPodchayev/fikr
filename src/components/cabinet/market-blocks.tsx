import type { CSSProperties, ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import type { HeatRow, MarketAlert } from "@/server/cabinet/market-metrics";

/**
 * Блоки «Конкурентов»: чипы фильтров, плитки, тепловая карта, алерты, цитаты.
 * Плоско, без градиентов и орхидеи. В карте один тон: тёплым помечено только
 * то, где мы (или сосед) заметно хуже рынка; красный — там, где речь о негативе.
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
      <summary className="pr flex h-11 cursor-pointer items-center gap-2 rounded-[10px] border border-line-strong bg-surface px-3.5 text-sm transition-colors hover:border-foreground">
        <span className="font-semibold text-ink-soft">{label}</span>
        <span className="truncate font-semibold">{value}</span>
        <svg viewBox="0 0 24 24" aria-hidden className="size-4 shrink-0 text-ink-soft" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      <ul className="absolute left-0 top-12 z-30 flex max-h-[22rem] w-64 flex-col gap-0.5 overflow-y-auto rounded-[10px] border border-line bg-surface p-2 shadow-raised">
        {options.map((option) => (
          <li key={option.key}>
            <Link
              href={option.href}
              aria-current={option.on && !multiple ? "true" : undefined}
              className={`pr flex min-h-11 items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-sm transition-colors hover:bg-surface-soft ${
                option.on ? "font-semibold text-foreground" : "font-medium text-ink-soft"
              }`}
            >
              <span
                aria-hidden
                className={`grid size-4 shrink-0 place-items-center border ${
                  multiple ? "rounded-[5px]" : "rounded-full"
                } ${option.on ? "border-foreground bg-foreground text-background" : "border-line-strong"}`}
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
}: {
  label: string;
  value: string | null;
  compare: ReactNode;
  /** Место в ряду. Каскада появления больше нет. */
  index?: number;
  /** Больше не нужны: анимации count-up нет. */
  locale?: string;
  count?: number | null;
}) {
  return (
    <section className="rz lift flex min-w-0 flex-col gap-1 rounded-[10px] border border-line bg-surface p-4">
      <h3 className="text-[13px] font-semibold leading-snug text-ink-soft">{label}</h3>
      <p className="text-[30px] font-semibold leading-[1.05] tracking-[-0.03em]">
        {value === null ? <span className="text-base text-ink-faint">—</span> : value}
      </p>
      <p className="text-xs leading-snug text-ink-faint">{compare}</p>
    </section>
  );
}

/**
 * Тепловая карта «тема × компания». Ячейка — доля негативных отзывов компании
 * по теме от всех её отзывов.
 *
 * Тон один, и он не про величину, а про отставание от рынка: рынок по теме —
 * медиана остальных банков, и ячейка теплеет, только если она выше рынка на
 * 2 п.п. (а при 4 п.п. ещё и обводится). «Как рынок» остаётся нейтральной:
 * градиента насыщенности и орхидеи в карте больше нет.
 */
/** Порог «заметно выше рынка», в долях (2 п.п. и 4 п.п.). */
const HEAT_WARN = 0.02;
const HEAT_ALARM = 0.04;

/** Медиана набора долей. */
function median(values: number[]): number | null {
  if (!values.length) return null;
  const rest = [...values].sort((a, b) => a - b);
  const mid = rest.length / 2;
  return rest.length % 2 ? rest[(rest.length - 1) / 2] : (rest[mid - 1] + rest[mid]) / 2;
}

/** Медиана долей по теме без учёта самой ячейки — это и есть «рынок» для неё. */
function medianWithout(shares: number[], skip: number): number | null {
  const rest = [...shares];
  const at = rest.indexOf(skip);
  if (at >= 0) rest.splice(at, 1);
  if (!rest.length) return null;
  rest.sort((a, b) => a - b);
  const mid = rest.length / 2;
  return rest.length % 2 ? rest[(rest.length - 1) / 2] : (rest[mid - 1] + rest[mid]) / 2;
}

export function HeatMap({
  rows,
  banks,
  ownBank,
  nameOf,
  labelOf,
  hrefOf,
  selected,
  headTopic,
  headMarket,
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
  /** Заголовок последней колонки: медиана по всем банкам строки. */
  headMarket: string;
  cellTitle: (bank: string, topic: string, count: number) => string;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="-mx-1 overflow-x-auto px-1">
        <table className="w-full min-w-[420px] border-separate border-spacing-x-1.5 border-spacing-y-1.5 text-sm">
          <thead>
            <tr>
              <th className="w-[34%] px-1 text-left text-[13px] font-semibold text-ink-faint">
                {headTopic}
              </th>
              {banks.map((bank) => (
                <th
                  key={bank}
                  className={`px-1 text-center text-[13px] leading-snug ${
                    bank === ownBank ? "font-semibold text-foreground" : "font-medium text-ink-soft"
                  }`}
                >
                  {bank}
                </th>
              ))}
              {/* «Рынок» — не банк: колонка без заливки, только цифра для сравнения. */}
              <th className="px-1 text-center text-[13px] font-medium leading-snug text-ink-faint">
                {headMarket}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const shares = row.cells.map((c) => c.share);
              return (
                <tr key={row.category} className="rv">
                  <th scope="row" className="px-1 text-left text-[13px] font-semibold leading-snug">
                    {nameOf(row.category)}
                  </th>
                  {banks.map((bank) => {
                    const cell = row.cells.find((c) => c.bankName === bank);
                    const share = cell?.share ?? 0;
                    const market = medianWithout(shares, share);
                    const over = market === null ? 0 : share - market;
                    const own = bank === ownBank;
                    const active =
                      selected?.bankName === bank && selected.category === row.category;
                    const tone =
                      over >= HEAT_ALARM
                        ? "bg-warn-soft text-warn font-semibold ring-1 ring-warn"
                        : over >= HEAT_WARN
                          ? "bg-warn-soft text-foreground font-medium"
                          : "bg-surface-soft text-foreground font-medium";
                    return (
                      <td key={bank} className="p-0">
                        <Link
                          href={hrefOf(bank, row.category)}
                          title={cellTitle(bank, nameOf(row.category), cell?.count ?? 0)}
                          aria-current={active ? "true" : undefined}
                          className={`pr flex h-9 items-center justify-center rounded-[9px] px-2 text-center text-[13px] tabular-nums transition-[outline-color] ${tone} ${
                            own ? "border-[1.5px] border-foreground" : ""
                          } ${
                            active
                              ? "outline outline-2 outline-offset-2 outline-foreground"
                              : "outline outline-2 outline-transparent"
                          }`}
                        >
                          {labelOf(share)}
                        </Link>
                      </td>
                    );
                  })}
                  <td className="p-0">
                    <span className="flex h-9 items-center justify-center px-2 text-center text-[13px] tabular-nums text-ink-faint">
                      {median(shares) === null ? "—" : labelOf(median(shares) as number)}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Легенда: что значит тон. Без слов — только образцы и пороги в п.п. */}
      <ul aria-hidden className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-faint">
        <li className="flex items-center gap-1.5">
          <span className="h-4 w-7 rounded-[5px] bg-surface-soft" />0
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-4 w-7 rounded-[5px] bg-warn-soft" />+2
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-4 w-7 rounded-[5px] bg-warn-soft ring-1 ring-warn" />+4
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-4 w-7 rounded-[5px] border-[1.5px] border-foreground bg-surface" />
          {ownBank}
        </li>
      </ul>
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
          className="rv flex gap-3 py-3 first:pt-0 last:pb-0"
        >
          <span
            aria-hidden
            className={`mt-1.5 size-2.5 shrink-0 rounded-full ${
              alert.kind === "negative_spike" ? "bg-danger" : "bg-warn"
            }`}
          />
          <span className="flex min-w-0 flex-col leading-snug">
            <span className="text-sm font-semibold">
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
  extra,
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
  /** Что показать под отзывом, например кнопки ответа. */
  extra?: (quote: { text: string; url: string | null }) => ReactNode;
}) {
  if (!quotes.length) return <p className="py-6 text-sm text-ink-faint">{empty}</p>;
  return (
    <ul className="flex flex-col divide-y divide-line">
      {quotes.map((quote, i) => (
        <li
          key={`${quote.bankName}-${quote.reviewedOn}-${i}`}
          style={{ "--i": Math.min(i, 8) } as CSSProperties}
          className="rv flex flex-col gap-1 py-3 first:pt-0 last:pb-0"
        >
          <p className="text-sm leading-snug">«{quote.text}»</p>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-faint">
            <span className="font-semibold text-ink-soft">{quote.bankName}</span>
            {quote.rating ? (
              <span className="inline-flex items-center gap-1 tabular-nums">
                {quote.rating}
                <svg
                  viewBox="0 0 24 24"
                  aria-hidden
                  className="size-3.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.7}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="m12 4.2 2.5 5 5.5.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.5-.8 2.5-5Z" />
                </svg>
              </span>
            ) : null}
            <span>{dateOf(quote.reviewedOn)}</span>
            <span>·</span>
            <span>{quote.source}</span>
            {quote.url ? (
              <a
                href={quote.url}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="pr -my-1.5 inline-block py-1.5 font-semibold text-accent hover:underline"
              >
                {openLabel}
              </a>
            ) : null}
          </p>
          {extra?.(quote)}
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
          className="rv flex flex-col gap-1 rounded-[10px] border border-line bg-surface p-4"
        >
          <p className="text-sm font-semibold tracking-[-0.02em]">{nameOf(row.system)}</p>
          <p className="text-2xl font-semibold tabular-nums tracking-[-0.03em]">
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
