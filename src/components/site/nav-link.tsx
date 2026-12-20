"use client";

import { Link, usePathname } from "@/i18n/navigation";

/**
 * Ссылка шапки: активный раздел — основным цветом и 600, остальные серым.
 * Сравниваем по префиксу, чтобы /company и /c/ подсвечивали свой раздел.
 */
export function NavLink({
  href,
  label,
  also = [],
}: {
  href: "/banks" | "/feed" | "/business";
  label: string;
  /** Чужие пути, которые принадлежат этому же разделу. */
  also?: string[];
}) {
  const pathname = usePathname();
  const active = [href, ...also].some((p) => pathname === p || pathname.startsWith(`${p}/`));

  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={
        active
          ? "font-semibold text-foreground"
          : "text-ink-soft transition-colors hover:text-foreground"
      }
    >
      {label}
    </Link>
  );
}
