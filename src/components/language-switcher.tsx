"use client";

import { useLocale } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";

/** Переключатель uz ⇄ ru, сохраняет текущий путь. */
export function LanguageSwitcher({ label }: { label: string }) {
  const locale = useLocale();
  const pathname = usePathname();
  const next = locale === "uz" ? "ru" : "uz";

  return (
    <Link
      href={pathname}
      locale={next}
      className="pr inline-flex h-9 items-center rounded-[10px] px-2 text-sm text-ink-soft hover:bg-surface-soft hover:text-foreground"
    >
      {label}
    </Link>
  );
}
