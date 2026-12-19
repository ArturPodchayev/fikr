import type { CSSProperties, ReactNode } from "react";

/**
 * Общие кирпичи кабинета: одна карточка, один заголовок секции, одна подсказка.
 * До этого на восьми экранах жили три карточные системы и три кегля заголовков.
 */

export function Card({
  children,
  className = "",
  index,
  reveal = "rz",
}: {
  children: ReactNode;
  className?: string;
  /** Место в ряду — задаёт задержку каскада. */
  index?: number;
  /** rz — видно сразу (первый экран), rv — появляется при прокрутке. */
  reveal?: "rz" | "rv";
}) {
  return (
    <section
      style={index === undefined ? undefined : ({ "--i": index } as CSSProperties)}
      className={`${reveal}${index === undefined ? "" : " st"} rounded-3xl bg-surface p-5 shadow-card ${className}`}
    >
      {children}
    </section>
  );
}

export function SectionTitle({ children, hint }: { children: ReactNode; hint?: string }) {
  return (
    <h2 className="flex items-start gap-1.5 text-lg font-extrabold leading-snug tracking-[-0.02em]">
      <span className="min-w-0">{children}</span>
      {hint ? <Hint text={hint} /> : null}
    </h2>
  );
}

/**
 * Подсказка «?» к метрике: человеческим языком, одной фразой.
 * На <details>, поэтому открывается и пальцем, и с клавиатуры — в отличие от title.
 */
export function Hint({ text }: { text: string }) {
  return (
    <details className="hint relative -my-1.5 shrink-0">
      <summary className="pr grid size-8 cursor-pointer list-none place-items-center">
        <span
          aria-hidden
          className="grid size-5 place-items-center rounded-full bg-surface-soft text-[11px] font-extrabold text-ink-soft"
        >
          ?
        </span>
        <span className="sr-only">{text}</span>
      </summary>
      <p className="absolute right-0 top-8 z-20 w-60 rounded-2xl bg-foreground px-3.5 py-2.5 text-xs font-medium leading-relaxed text-background shadow-raised">
        {text}
      </p>
    </details>
  );
}

/**
 * Плитка показателя: подпись, «?», число, дельта к прошлому периоду.
 * Нет значения — пишем словами, не крупной цифрой: ноль в кабинете читается как оценка.
 */
export function Metric({
  label,
  value,
  hint,
  delta,
  bar,
  note,
  href,
  accent = false,
  dim = false,
  index = 0,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  delta?: ReactNode;
  /** Полоска состава под числом: из чего сложилась доля. */
  bar?: ReactNode;
  note?: string;
  href?: ReactNode;
  accent?: boolean;
  dim?: boolean;
  index?: number;
}) {
  return (
    <div
      style={{ "--i": index } as CSSProperties}
      className={`rz st flex min-w-0 flex-col gap-1.5 rounded-3xl p-5 ${
        accent ? "bg-brand text-white" : "bg-surface text-foreground shadow-card"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <h3
          className={`text-[13px] font-bold leading-snug ${accent ? "text-white/85" : "text-ink-soft"}`}
        >
          {label}
        </h3>
        <div className="flex shrink-0 items-start gap-1">
          {delta}
          {hint && !accent ? <Hint text={hint} /> : null}
        </div>
      </div>
      <p
        className={
          dim
            ? `mt-0.5 text-base font-bold leading-snug ${accent ? "text-white/80" : "text-ink-soft"}`
            : `tabular-nums font-extrabold tracking-[-0.04em] ${
                accent ? "text-[40px] leading-[1]" : "text-[30px] leading-[1.05]"
              }`
        }
      >
        {value}
      </p>
      {bar}
      {note ? (
        <p className={`text-xs leading-snug ${accent ? "text-white/75" : "text-ink-soft"}`}>{note}</p>
      ) : null}
      {href}
    </div>
  );
}

/** Строка «фильтр ▾» одной высоты для всех выпадашек раздела. */
export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs font-bold text-ink-soft">
      {label}
      {children}
    </label>
  );
}

export const selectClass =
  "h-10 min-w-0 rounded-2xl border border-line bg-surface px-3 text-sm font-semibold text-foreground transition-colors hover:border-brand focus-visible:border-brand";
