import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";

/**
 * Фильтр-чип: обычная GET-ссылка, поэтому работает без JS.
 * Один компонент на все фильтры сайта (лента, справочник банков).
 */
export function Chip({
  href,
  active,
  count,
  children,
}: {
  href: string;
  active: boolean;
  /** Сколько элементов под фильтром; не показываем, когда счёт не нужен. */
  count?: number;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`pr inline-flex h-11 flex-none items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition ${
        active
          ? "bg-foreground text-background"
          : "border border-line-strong bg-surface text-ink-soft hover:text-foreground"
      }`}
    >
      {children}
      {count === undefined ? null : (
        <span className="text-[13px] opacity-65">{count}</span>
      )}
    </Link>
  );
}
