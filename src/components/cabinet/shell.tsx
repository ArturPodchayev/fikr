import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { logoutAction } from "@/app/[locale]/cabinet/actions";
import { BrandLogo } from "@/components/brand-logo";
import { LanguageSwitcher } from "@/components/language-switcher";
import { Link } from "@/i18n/navigation";
import type { CabinetMember } from "@/server/cabinet/auth";
import { NavIcon } from "./nav-icon";

export type CabinetSection =
  | "dashboard"
  | "queue"
  | "analytics"
  | "rating"
  | "achievements"
  | "settings";

const SECTIONS: { key: CabinetSection; href: string }[] = [
  { key: "dashboard", href: "/cabinet" },
  { key: "queue", href: "/cabinet/queue" },
  { key: "analytics", href: "/cabinet/analytics" },
  { key: "rating", href: "/cabinet/rating" },
  { key: "achievements", href: "/cabinet/achievements" },
  { key: "settings", href: "/cabinet/settings" },
];

/**
 * Кабинет: сайдбар с разделами слева, шапка с названием раздела и компанией сверху.
 * На узком экране сайдбар превращается в горизонтальную ленту над содержимым.
 */
export function CabinetShell({
  member,
  active,
  title,
  subtitle,
  children,
}: {
  member: CabinetMember;
  active: CabinetSection;
  title?: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const t = useTranslations("cabinet");
  const tc = useTranslations("common");
  const locale = useLocale();

  return (
    <div className="light flex min-h-full flex-1 flex-col gap-4 bg-background p-3 text-foreground lg:flex-row lg:gap-5 lg:p-5">
      <nav className="flex shrink-0 flex-col gap-6 rounded-3xl bg-surface p-4 shadow-card lg:w-60 lg:p-5">
        <Link href="/cabinet" className="hidden items-baseline gap-2 px-2 lg:flex">
          <BrandLogo className="text-xl" />
        </Link>
        <ul className="flex gap-1 overflow-x-auto lg:flex-col lg:gap-1.5 lg:overflow-visible">
          {SECTIONS.map((s) => (
            <li key={s.key} className="shrink-0">
              <Link
                href={s.href}
                aria-current={s.key === active ? "page" : undefined}
                className={`flex items-center gap-2.5 rounded-2xl px-3 py-2.5 text-sm font-bold transition-colors lg:px-3.5 ${
                  s.key === active
                    ? "bg-brand-soft text-brand"
                    : "text-ink-soft hover:bg-surface-soft hover:text-foreground"
                }`}
              >
                <NavIcon section={s.key} className="size-[18px] shrink-0" />
                <span className="whitespace-nowrap">{t(`nav.${s.key}`)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <div className="flex min-w-0 flex-1 flex-col gap-4 lg:gap-5">
        <header className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <div className="min-w-0">
            <h1 className="text-[26px] font-extrabold leading-tight tracking-[-0.03em] sm:text-[32px]">
              {title ?? t(`nav.${active}`)}
            </h1>
            {subtitle ? <p className="mt-0.5 text-sm text-ink-soft">{subtitle}</p> : null}
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-3 text-sm">
            <Link
              href={`/company/${member.companySlug}`}
              className="pr rounded-2xl bg-surface px-3.5 py-2 font-semibold text-ink-soft shadow-card hover:text-foreground"
            >
              {t("nav.publicPage")}
            </Link>
            <div className="flex items-center gap-2.5 rounded-2xl bg-surface px-3.5 py-2 shadow-card">
              <span
                aria-hidden
                className="grid size-7 place-items-center rounded-full bg-brand-soft text-xs font-extrabold text-brand"
              >
                {member.companyName.charAt(0)}
              </span>
              <span className="flex flex-col leading-tight">
                <span className="text-[13px] font-bold">{member.companyName}</span>
                <span className="text-[11px] text-ink-faint">{t(`role.${member.role}`)}</span>
              </span>
            </div>
            <LanguageSwitcher label={tc("switchLanguage")} />
            <form action={logoutAction}>
              <input type="hidden" name="locale" value={locale} />
              <button type="submit" className="pr font-semibold text-ink-faint hover:text-danger">
                {t("nav.logout")}
              </button>
            </form>
          </div>
        </header>
        <main className="flex flex-1 flex-col gap-4 lg:gap-5">{children}</main>
      </div>
    </div>
  );
}

export function CabinetSkeleton() {
  return (
    <div className="light flex flex-1 gap-5 bg-background p-5" aria-hidden>
      <div className="hidden h-96 w-60 animate-pulse rounded-3xl bg-surface-soft lg:block" />
      <div className="flex flex-1 animate-pulse flex-col gap-5">
        <div className="h-10 w-56 rounded-2xl bg-surface-soft" />
        <div className="h-32 rounded-3xl bg-surface-soft" />
        <div className="h-64 rounded-3xl bg-surface-soft" />
      </div>
    </div>
  );
}
