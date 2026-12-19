import { useTranslations } from "next-intl";
import { getPathname } from "@/i18n/navigation";
import { useLocale } from "next-intl";

/** GET-форма поиска: работает без JS, ведёт на /search?q=. */
export function CompanySearchForm({ defaultValue = "" }: { defaultValue?: string }) {
  const t = useTranslations("web.home");
  const locale = useLocale();

  return (
    <form action={getPathname({ href: "/search", locale })} method="get" role="search" className="flex gap-2">
      <input
        type="search"
        name="q"
        defaultValue={defaultValue}
        placeholder={t("searchPlaceholder")}
        aria-label={t("searchPlaceholder")}
        minLength={2}
        className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-4 py-2.5 shadow-card outline-none transition-colors placeholder:text-ink-faint focus:border-brand focus:ring-2 focus:ring-brand/20"
      />
      <button
        type="submit"
        className="pr rounded-xl bg-primary px-4 py-2.5 font-semibold text-primary-ink"
      >
        {t("searchButton")}
      </button>
    </form>
  );
}
