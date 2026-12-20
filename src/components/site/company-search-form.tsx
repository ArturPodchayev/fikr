import { useTranslations } from "next-intl";
import { getPathname } from "@/i18n/navigation";
import { useLocale } from "next-intl";

/** GET-форма поиска: работает без JS, ведёт на /search?q=. */
export function CompanySearchForm({ defaultValue = "" }: { defaultValue?: string }) {
  const t = useTranslations("web.home");
  const locale = useLocale();

  return (
    <form action={getPathname({ href: "/search", locale })} method="get" role="search" className="flex gap-2">
      <label className="flex h-12 min-w-0 flex-1 items-center gap-2.5 rounded-[10px] border border-line-strong bg-surface px-3.5 focus-within:border-foreground">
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
          className="min-w-0 flex-1 text-ellipsis bg-transparent py-2.5 font-medium outline-none placeholder:text-ink-faint"
        />
      </label>
      <button
        type="submit"
        className="pr inline-flex h-12 flex-none items-center rounded-[10px] border border-line-strong bg-surface px-3.5 font-semibold sm:px-4 hover:bg-surface-soft"
      >
        {t("searchButton")}
      </button>
    </form>
  );
}
