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
      className="text-sm font-medium text-stone-600 hover:text-stone-900"
    >
      {label}
    </Link>
  );
}
