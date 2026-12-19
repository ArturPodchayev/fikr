import { useTranslations } from "next-intl";
import { getPathname } from "@/i18n/navigation";
import { useLocale } from "next-intl";

/** GET-форма поиска: работает без JS, ведёт на /search?q=. */
export function CompanySearchForm({ defaultValue = "" }: { defaultValue?: string }) {
  const t = useTranslations("web.home");
  const locale = useLocale();

  return (
    <form action={getPathname({ href: "/search", locale })} method="get" role="search" className="flex gap-2">
      <label className="glass flex min-w-0 flex-1 items-center gap-2.5 rounded-full px-4">
        <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden className="flex-none text-ink-soft">
          <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2.4" fill="none" />
          <path d="M20 20l-4-4" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
        <input
          type="search"
          name="q"
          defaultValue={defaultValue}
          placeholder={t("searchPlaceholder")}
          aria-label={t("searchPlaceholder")}
          minLength={2}
          className="min-w-0 flex-1 bg-transparent py-2.5 font-semibold outline-none placeholder:text-ink-faint"
        />
      </label>
      <button
        type="submit"
        className="pr rounded-full bg-primary px-5 py-2.5 font-bold text-primary-ink"
      >
        {t("searchButton")}
      </button>
    </form>
  );
}
