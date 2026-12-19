import type { CSSProperties } from "react";
import Link from "next/link";
import type { HeatRow } from "@/server/cabinet/market-metrics";

/**
 * Блоки медиа-среза. Отличие от кабинета — ссылки обычные (страница вне
 * [locale]) и в тепловой карте ячейки не кликаются: цитат мы здесь не даём,
 * проваливаться некуда.
 */

export function Chips({
  chips,
  index = 0,
}: {
  chips: { key: string; label: string; href?: string; active?: boolean }[];
  index?: number;
}) {
  return (
    <ul style={{ "--i": index } as CSSProperties} className="rz st flex flex-wrap items-center gap-1.5" role="list">
      {chips.map((chip) => {
        const className = chip.active
          ? "border-transparent bg-brand font-bold text-white"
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
            <th className="w-[24%] px-1 text-left text-[13px] font-bold text-ink-faint">{headTopic}</th>
            {banks.map((bank) => (
              <th key={bank} className="px-1 text-center text-[12px] font-semibold leading-snug text-ink-soft">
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
                return (
                  <td key={bank} className="p-0">
                    <span
                      title={cellTitle(bank, nameOf(row.category), cell?.count ?? 0)}
                      className={`block rounded-xl px-2 py-2.5 text-center text-[13px] font-bold tabular-nums ${
                        strength >= 55 ? "text-white" : "text-foreground"
                      }`}
                      style={{
                        backgroundColor: `color-mix(in oklab, var(--brand) ${Math.max(6, strength)}%, var(--surface-soft))`,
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
