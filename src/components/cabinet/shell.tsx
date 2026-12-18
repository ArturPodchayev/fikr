import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { logoutAction } from "@/app/[locale]/cabinet/actions";
import { LanguageSwitcher } from "@/components/language-switcher";
import { Link } from "@/i18n/navigation";
import type { CabinetMember } from "@/server/cabinet/auth";

export type CabinetSection = "queue" | "analytics" | "settings";

/** Шапка кабинета: компания, разделы, язык, выход. */
export function CabinetShell({
  member,
  active,
  children,
}: {
  member: CabinetMember;
  active: CabinetSection;
  children: ReactNode;
}) {
  const t = useTranslations("cabinet");
  const tc = useTranslations("common");
  const locale = useLocale();
  const sections: { key: CabinetSection; href: string }[] = [
    { key: "queue", href: "/cabinet" },
    { key: "analytics", href: "/cabinet/analytics" },
    { key: "settings", href: "/cabinet/settings" },
  ];

  return (
    <div className="flex flex-1 flex-col bg-background">
      <header className="sticky top-0 z-20 border-b border-line bg-surface">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link href="/cabinet" className="flex items-baseline gap-2">
            <span className="text-lg font-bold tracking-tight">
              fikr<span className="text-brand">.uz</span>
            </span>
            <span className="text-sm font-semibold text-stone-700">{member.companyName}</span>
          </Link>
          <nav className="flex items-center gap-1 text-sm font-medium">
            {sections.map((s) => (
              <Link
                key={s.key}
                href={s.href}
                className={
                  s.key === active
                    ? "rounded-md bg-brand-soft px-2.5 py-1 font-semibold text-brand-strong"
                    : "rounded-md px-2.5 py-1 text-stone-600 hover:bg-stone-100 hover:text-stone-900"
                }
              >
                {t(`nav.${s.key}`)}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-4 text-sm">
            <Link href={`/company/${member.companySlug}`} className="text-stone-600 hover:text-stone-900">
              {t("nav.publicPage")}
            </Link>
            <LanguageSwitcher label={tc("switchLanguage")} />
            <span className="hidden text-stone-500 md:inline">{member.email}</span>
            <form action={logoutAction}>
              <input type="hidden" name="locale" value={locale} />
              <button type="submit" className="font-medium text-stone-600 hover:text-red-600">
                {t("nav.logout")}
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6 sm:py-8">{children}</main>
    </div>
  );
}

export function CabinetSkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-6xl animate-pulse flex-col gap-4 px-4 py-6" aria-hidden>
      <div className="h-8 w-48 rounded bg-stone-200" />
      <div className="h-32 rounded-xl bg-stone-200" />
      <div className="h-64 rounded-xl bg-stone-200" />
    </div>
  );
}
