import type { CSSProperties } from "react";

/**
 * Схемы экранов кабинета для лендинга /business. Это не скриншот и не
 * выдуманные данные: абстрактные полосы и ячейки в токенах темы показывают
 * форму экрана, подпись рядом говорит, что именно там считается.
 */

function Frame({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <figure className="flex flex-col gap-2">
      <div className="rounded-[20px] border border-line bg-background/60 p-3.5" aria-hidden>
        {children}
      </div>
      <figcaption className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
        {label}
      </figcaption>
    </figure>
  );
}

const BAR = "h-2 rounded-full";

/** Очередь: три дела, у верхнего горит срок. */
export function QueuePreview({ label }: { label: string }) {
  const rows = [
    { w: "74%", tone: "bg-danger", chip: "bg-danger-soft text-danger", time: "3 д" },
    { w: "58%", tone: "bg-warn", chip: "bg-warn-soft text-warn", time: "6 ч" },
    { w: "66%", tone: "bg-ok", chip: "bg-emerald-100 text-emerald-700", time: "21 м" },
  ];
  return (
    <Frame label={label}>
      <ul className="flex flex-col gap-2.5">
        {rows.map((row) => (
          <li key={row.time} className="flex items-center gap-2.5 rounded-xl bg-surface px-2.5 py-2">
            <span className={`size-2 flex-none rounded-full ${row.tone}`} />
            <span className="flex min-w-0 flex-1 flex-col gap-1.5">
              <span className={`${BAR} bg-stone-300`} style={{ width: row.w }} />
              <span className={`${BAR} w-1/3 bg-stone-200`} />
            </span>
            <span className={`flex-none rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${row.chip}`}>
              {row.time}
            </span>
          </li>
        ))}
      </ul>
    </Frame>
  );
}

/** Сравнение с рынком: вы и соседи по одной шкале. */
export function MarketPreview({ label, you, market }: { label: string; you: string; market: string }) {
  const pairs = [
    { mine: 62, rivals: 44 },
    { mine: 38, rivals: 57 },
  ];
  return (
    <Frame label={label}>
      <div className="flex flex-col gap-3">
        {pairs.map((pair, i) => (
          <div key={i} className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <span className="w-10 flex-none text-[10px] font-bold text-accent">{you}</span>
              <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-stone-100">
                <span
                  className="block h-full rounded-full bg-gradient-to-r from-orchid to-accent"
                  style={{ width: `${pair.mine}%` }}
                />
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-10 flex-none text-[10px] font-bold text-ink-faint">{market}</span>
              <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-stone-100">
                <span className="block h-full rounded-full bg-stone-300" style={{ width: `${pair.rivals}%` }} />
              </span>
            </div>
          </div>
        ))}
      </div>
    </Frame>
  );
}

/** Тепловая карта: темы по неделям, тёплое — там, где жалоб больше. */
export function HeatPreview({ label }: { label: string }) {
  const grid = [
    [0.15, 0.3, 0.75, 0.4, 0.2],
    [0.4, 0.9, 0.55, 0.2, 0.3],
    [0.2, 0.25, 0.35, 0.65, 0.85],
  ];
  return (
    <Frame label={label}>
      <div className="flex flex-col gap-1.5">
        {grid.map((row, y) => (
          <div key={y} className="flex gap-1.5">
            <span className="h-6 w-10 flex-none self-center rounded-full bg-stone-200" />
            {row.map((value, x) => (
              <span
                key={x}
                className="h-6 flex-1 rounded-md"
                style={{ background: `rgba(233,169,222,${0.08 + value * 0.62})` } as CSSProperties}
              />
            ))}
          </div>
        ))}
      </div>
    </Frame>
  );
}
