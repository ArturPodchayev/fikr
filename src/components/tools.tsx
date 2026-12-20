import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { RevealWatcher } from "@/components/motion";
import type { AdminViewer } from "@/server/admin/access";

/**
 * Общий хром служебных разделов (/admin и /media): плоские карточки на
 * бумажном фоне, движение v5 (.rz/.rv/.lift).
 *
 * Ссылки — обычный next/link с готовым href: /admin живёт вне [locale], а
 * /media внутри, и язык в свои адреса подставляет сам.
 */

export function ToolShell({
  title,
  subtitle,
  viewer,
  tabs,
  children,
}: {
  title: string;
  subtitle?: string;
  viewer: AdminViewer;
  tabs?: { href: string; label: string; active?: boolean }[];
  children: ReactNode;
}) {
  return (
    <div className="light flex min-h-full flex-1 flex-col gap-4 bg-background p-3 text-foreground lg:gap-5 lg:p-6">
      <header className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-[26px] font-extrabold leading-tight tracking-[-0.03em] sm:text-[32px]">
            {title}
          </h1>
          {subtitle ? <p className="mt-0.5 text-sm text-ink-soft">{subtitle}</p> : null}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2 text-sm">
          {tabs?.map((tab) => (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={tab.active ? "page" : undefined}
              className={`pr inline-flex h-10 items-center rounded-[10px] px-3.5 font-semibold ${
                tab.active
                  ? "bg-foreground text-background"
                  : "border border-line-strong bg-surface text-ink-soft hover:text-foreground"
              }`}
            >
              {tab.label}
            </Link>
          ))}
          <span className="inline-flex h-10 items-center rounded-[10px] border border-line bg-surface px-3.5 text-[13px] font-semibold">
            {viewer.label}
          </span>
        </div>
      </header>
      <main className="page flex flex-1 flex-col gap-4 lg:gap-5">{children}</main>
      <RevealWatcher />
    </div>
  );
}

/** Экран без доступа: не 404, иначе непонятно, куда идти логиниться. */
export function Gate({
  title,
  hint,
  links,
}: {
  title: string;
  hint: string;
  links: { href: string; label: string }[];
}) {
  return (
    <div className="light flex min-h-full flex-1 items-center justify-center bg-background p-6 text-foreground">
      <section className="rz flex max-w-md flex-col gap-3 rounded-xl border border-line bg-surface p-7">
        <h1 className="text-2xl font-extrabold tracking-[-0.03em]">{title}</h1>
        <p className="text-sm leading-relaxed text-ink-soft">{hint}</p>
        <div className="mt-1 flex flex-wrap gap-2">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="pr inline-flex h-11 items-center rounded-[10px] bg-primary px-4 text-sm font-semibold text-primary-ink"
            >
              {link.label}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

/** Карточка-раздел с номером и подписью. */
export function Block({
  n,
  title,
  hint,
  first,
  children,
  className = "",
}: {
  n?: number;
  title: string;
  hint?: ReactNode;
  /** Первый экран показываем сразу, остальное — по приходу в экран. */
  first?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`${first ? "rz" : "rv"} flex flex-col gap-3 rounded-xl border border-line bg-surface p-5 ${className}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
          {n ? `${n} · ` : ""}
          {title}
        </h2>
        {hint ? <p className="text-xs text-ink-faint">{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** Плитка с крупным числом. */
export function Tile({
  label,
  value,
  count,
  hint,
  index = 0,
  tone = "plain",
}: {
  label: string;
  value: string;
  /** Осталось от счётчика: значение уже пришло строкой в `value`. */
  count?: number | null;
  hint?: ReactNode;
  index?: number;
  tone?: "plain" | "brand" | "danger";
}) {
  const color =
    tone === "brand" ? "text-accent" : tone === "danger" ? "text-danger" : "text-foreground";
  return (
    <div
      style={{ "--i": Math.min(index, 8) } as CSSProperties}
      className="rz lift flex min-w-0 flex-col gap-1 rounded-[10px] border border-line bg-surface p-4"
    >
      <h3 className="text-[13px] font-semibold leading-snug text-ink-soft">{label}</h3>
      <p className={`text-[30px] font-semibold leading-[1.05] tracking-[-0.03em] ${color}`}>{value}</p>
      {hint ? <p className="text-xs leading-snug text-ink-faint">{hint}</p> : null}
    </div>
  );
}

/** Таблица: горизонтальная прокрутка на узком экране, числа не прыгают. */
export function Table({
  head,
  children,
  minWidth = 560,
}: {
  head: ReactNode[];
  children: ReactNode;
  minWidth?: number;
}) {
  return (
    <div className="-mx-1 overflow-x-auto px-1">
      <table className="w-full text-sm" style={{ minWidth }}>
        <thead>
          <tr className="border-b border-line text-left">
            {head.map((cell, i) => (
              <th
                key={i}
                className={`px-2 pb-2 text-[12px] font-semibold uppercase tracking-wide text-ink-faint ${
                  i ? "text-right" : ""
                }`}
              >
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

export function Row({ index, children }: { index: number; children: ReactNode }) {
  return (
    <tr style={{ "--i": Math.min(index, 8) } as CSSProperties} className="rv">
      {children}
    </tr>
  );
}

/** Ячейка с числом: правый край, табличные цифры, при нуле — бледная. */
export function Num({ children, dim }: { children: ReactNode; dim?: boolean }) {
  return (
    <td
      data-num
      className={`px-2 py-2.5 text-right font-semibold ${dim ? "text-ink-faint" : ""}`}
    >
      {children}
    </td>
  );
}

export function Name({ children }: { children: ReactNode }) {
  return <td className="px-2 py-2.5 font-bold">{children}</td>;
}

const BAR_COLORS = {
  brand: "var(--brand)",
  soft: "var(--petal)",
  danger: "var(--danger)",
  ok: "var(--ok)",
} as const;

/**
 * Полоса доли: дорожка во всю ширину, заливка растёт слева (.grow). Нулевая
 * доля — пустая дорожка, а не обрубок в пару пикселей: обрубок читается как
 * «немного», хотя там ноль.
 */
export function Bar({
  share,
  tone = "brand",
  title,
  track,
}: {
  share: number;
  tone?: keyof typeof BAR_COLORS;
  title?: string;
  /** Показать дорожку под полосой: нужна там, где ноль сам по себе значим. */
  track?: boolean;
}) {
  const width = Math.max(0, Math.min(100, share * 100));
  return (
    <span
      title={title}
      className={`block h-2 w-full overflow-hidden rounded-full ${track ? "bg-surface-soft" : ""}`}
    >
      <span
        className="grow block h-full rounded-full"
        style={{ width: `${width}%`, backgroundColor: BAR_COLORS[tone] }}
      />
    </span>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-6 text-sm text-ink-faint">{children}</p>;
}
