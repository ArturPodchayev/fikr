import { Link } from "@/i18n/navigation";
import type { HeatRow } from "@/server/cabinet/market-metrics";

/**
 * Блоки медиа-среза. Отличие от кабинета — в тепловой карте ячейки не
 * кликаются: цитат мы здесь не даём, проваливаться некуда.
 */

export function Chips({
  chips,
}: {
  chips: { key: string; label: string; href?: string; active?: boolean }[];
}) {
  return (
    <ul className="rz flex flex-wrap items-center gap-1.5" role="list">
      {chips.map((chip) => {
        const className = chip.active
          ? "border-transparent bg-foreground font-semibold text-background"
          : "border-line-strong bg-surface font-semibold text-ink-soft hover:text-foreground";
        return (
          <li key={chip.key}>
            {chip.href ? (
              <Link
                href={chip.href}
                aria-current={chip.active ? "true" : undefined}
                className={`pr flex h-11 items-center rounded-full border px-4 text-sm transition-colors ${className}`}
              >
                {chip.label}
              </Link>
            ) : (
              <span className={`flex h-11 items-center rounded-full border px-4 text-sm ${className}`}>
                {chip.label}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Тепловая карта «тема × компания». Ячейка — доля негативных отзывов компании
 * по теме от всех её отзывов: большая компания не выглядит хуже только потому,
 * что отзывов у неё больше.
 */
export function HeatMap({
  rows,
  banks,
  nameOf,
  labelOf,
  headTopic,
  cellTitle,
}: {
  rows: HeatRow[];
  banks: string[];
  nameOf: (category: HeatRow["category"]) => string;
  labelOf: (share: number) => string;
  headTopic: string;
  cellTitle: (bank: string, topic: string, count: number) => string;
}) {
  const max = Math.max(...rows.flatMap((r) => r.cells.map((c) => c.share)), 0.01);
  return (
    <div className="-mx-1 overflow-x-auto px-1">
      <table className="w-full min-w-[640px] border-separate border-spacing-x-1.5 border-spacing-y-1.5 text-sm">
        <thead>
          <tr>
            <th className="w-[24%] px-1 text-left text-[13px] font-semibold text-ink-faint">{headTopic}</th>
            {banks.map((bank) => (
              <th key={bank} className="px-1 text-center text-[12px] font-semibold leading-snug text-ink-soft">
                {bank}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.category} className="rv">
              <th scope="row" className="px-1 text-left text-[13px] font-semibold leading-snug">
                {nameOf(row.category)}
              </th>
              {banks.map((bank) => {
                const cell = row.cells.find((c) => c.bankName === bank);
                const share = cell?.share ?? 0;
                const strength = Math.round((share / max) * 100);
                return (
                  <td key={bank} className="p-0">
                    <span
                      title={cellTitle(bank, nameOf(row.category), cell?.count ?? 0)}
                      className={`block rounded-[10px] px-2 py-2.5 text-center text-[13px] font-semibold tabular-nums ${
                        strength >= 55 ? "text-warn" : "text-foreground"
                      }`}
                      style={{
                        backgroundColor:
                          strength >= 55
                            ? "var(--warn-soft)"
                            : strength >= 28
                              ? "color-mix(in oklab, var(--warn-soft) 55%, var(--surface-soft))"
                              : "var(--surface-soft)",
                      }}
                    >
                      {labelOf(share)}
                    </span>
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
