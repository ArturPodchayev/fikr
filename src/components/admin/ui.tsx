import type { ReactNode } from "react";
import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { RevealWatcher } from "@/components/motion";
import type { AdminViewer } from "@/server/admin/access";

/**
 * Хром /admin в стиле кабинета: тёмная орхидея (.cab), сайдбар слева,
 * шапка с тем, кто вошёл. Свой файл, а не components/tools.tsx: тот общий
 * с /media, и его вид меняется вместе с /media.
 */

export interface AdminNavItem {
  href: string;
  label: string;
  /** Внешний раздел — откроется в новой вкладке. */
  external?: boolean;
}

export function AdminShell({
  viewer,
  sections,
  links,
  children,
}: {
  viewer: AdminViewer;
  /** Якоря по разделам страницы. */
  sections: AdminNavItem[];
  /** Переходы в другие экраны: пульс, рынок, сайт. */
  links: AdminNavItem[];
  children: ReactNode;
}) {
  return (
    <div className="cab flex min-h-dvh flex-1 flex-col bg-background text-foreground lg:flex-row">
      <nav className="flex shrink-0 flex-col gap-5 border-b border-line bg-surface p-3 lg:sticky lg:top-0 lg:h-dvh lg:w-[220px] lg:border-b-0 lg:border-r lg:p-4">
        <Link href="/admin" className="flex items-baseline gap-2 px-2">
          <BrandLogo className="text-xl" />
          <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-accent">
            admin
          </span>
        </Link>
        <ul className="-mx-1 flex gap-1 overflow-x-auto px-1 text-sm lg:flex-col lg:overflow-visible">
          {sections.map((s) => (
            <li key={s.href} className="shrink-0">
              <a
                href={s.href}
                className="pr flex h-10 items-center rounded-[10px] px-3 font-semibold text-ink-soft hover:bg-surface-soft hover:text-foreground"
              >
                {s.label}
              </a>
            </li>
          ))}
        </ul>
        <div className="hidden flex-col gap-1 border-t border-line pt-4 text-sm lg:flex">
          <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-ink-faint">
            Экраны
          </p>
          {links.map((l) => (
            <NavLink key={l.href} item={l} />
          ))}
        </div>
      </nav>

      <div className="flex min-w-0 flex-1 flex-col gap-4 p-3 lg:gap-5 lg:p-5">
        <header className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <div className="min-w-0 flex-1">
            <h1 className="h-page">Сводка команды</h1>
            <p className="mt-0.5 text-sm text-ink-soft">
              Что происходит сейчас: отзывы, ответы, кабинеты. Время — Ташкент.
            </p>
          </div>
          <span className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-line bg-surface px-3.5 text-[13px] font-semibold">
            <span aria-hidden className="live-dot size-2 rounded-full bg-ok" />
            {viewer.label}
          </span>
        </header>
        <main className="page flex flex-1 flex-col gap-4 lg:gap-5">{children}</main>
      </div>
      <RevealWatcher />
    </div>
  );
}

function NavLink({ item }: { item: AdminNavItem }) {
  return (
    <Link
      href={item.href}
      target={item.external ? "_blank" : undefined}
      rel={item.external ? "noreferrer" : undefined}
      className="pr flex h-10 items-center justify-between rounded-[10px] px-3 font-semibold text-ink-soft hover:bg-surface-soft hover:text-foreground"
    >
      {item.label}
      <span aria-hidden className="text-ink-faint">
        ↗
      </span>
    </Link>
  );
}

/** Экран без доступа — в том же тёмном виде, что и сама страница. */
export function AdminGate({
  title,
  hint,
  links,
}: {
  title: string;
  hint: string;
  links: { href: string; label: string }[];
}) {
  return (
    <div className="cab flex min-h-dvh flex-1 items-center justify-center bg-background p-6 text-foreground">
      <section className="rz flex max-w-md flex-col gap-4 rounded-[14px] border border-line bg-surface p-7">
        <BrandLogo className="text-xl" />
        <h1 className="text-2xl font-semibold tracking-[-0.03em]">{title}</h1>
        <p className="text-sm leading-relaxed text-ink-soft">{hint}</p>
        <div className="flex flex-wrap gap-2">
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

export function AdminSkeleton() {
  return (
    <div className="cab flex min-h-dvh flex-1 bg-background" aria-hidden>
      <div className="hidden w-[220px] shrink-0 border-r border-line bg-surface lg:block" />
      <div className="flex flex-1 flex-col gap-5 p-5">
        <div className="sk h-10 w-56 rounded-[10px]" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="sk h-32 rounded-[12px]" />
          ))}
        </div>
        <div className="sk h-64 rounded-[12px]" />
      </div>
    </div>
  );
}

/** Быстрое действие: большая плитка-ссылка с подписью. */
export function Action({
  href,
  title,
  hint,
  external,
  primary,
}: {
  href: string;
  title: string;
  hint: string;
  external?: boolean;
  primary?: boolean;
}) {
  return (
    <Link
      href={href}
      target={external ? "_blank" : undefined}
      rel={external ? "noreferrer" : undefined}
      className={`pr lift flex min-w-0 flex-col gap-1 rounded-[12px] border p-4 ${
        primary ? "border-transparent bg-primary text-primary-ink" : "border-line bg-surface hover:border-line-strong"
      }`}
    >
      <span className="flex items-center justify-between gap-2 text-[15px] font-semibold">
        {title}
        <span aria-hidden className={primary ? "" : "text-ink-faint"}>
          ↗
        </span>
      </span>
      <span className={`text-xs leading-snug ${primary ? "opacity-80" : "text-ink-faint"}`}>{hint}</span>
    </Link>
  );
}

/**
 * Столбики по часам за сутки: высота — доля от пика, пустой час — тонкая
 * черта, чтобы ноль читался нулём, а не пропуском.
 */
export function HourBars({ values, label }: { values: number[]; label: string }) {
  const peak = Math.max(1, ...values);
  return (
    <div role="img" aria-label={label} className="flex h-12 items-end gap-[3px]">
      {values.map((v, i) => (
        <span
          key={i}
          title={`${v}`}
          className={`grow-y block flex-1 rounded-[3px] ${v ? "bg-brand" : "bg-line"}`}
          style={{ height: v ? `${Math.max(12, (v / peak) * 100)}%` : "2px" }}
        />
      ))}
    </div>
  );
}

/** Метка статуса отзыва. */
export function Pill({ tone, children }: { tone: "ok" | "warn" | "danger" | "plain"; children: ReactNode }) {
  const cls =
    tone === "ok"
      ? "bg-ok-soft text-ok"
      : tone === "warn"
        ? "bg-warn-soft text-warn"
        : tone === "danger"
          ? "bg-danger-soft text-danger"
          : "bg-surface-soft text-ink-soft";
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${cls}`}>
      {children}
    </span>
  );
}
