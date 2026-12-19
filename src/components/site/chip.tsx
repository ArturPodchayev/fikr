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
      className={`pr inline-flex h-11 flex-none items-center gap-1.5 rounded-full px-4 text-sm font-bold transition ${
        active ? "bg-primary text-primary-ink" : "bg-white/[0.08] text-foreground hover:bg-white/[0.14]"
      }`}
    >
      {children}
      {count === undefined ? null : (
        <span className={`text-[13px] tabular-nums ${active ? "text-primary-ink/70" : "text-ink-faint"}`}>
          {count}
        </span>
      )}
    </Link>
  );
}
