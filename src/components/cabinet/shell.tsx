import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { logoutAction } from "@/app/[locale]/cabinet/actions";
import { BrandLogo } from "@/components/brand-logo";
import { LanguageSwitcher } from "@/components/language-switcher";
import { Link } from "@/i18n/navigation";
import { RevealWatcher } from "@/components/motion";
import type { AudienceFilter } from "@/server/ai/audience";
import type { CabinetMember } from "@/server/cabinet/auth";
import { AudienceSwitch } from "./audience-switch";
import { CabinetNav } from "./cabinet-nav";
import { FeedbackButton } from "./feedback-button";
import { ThemeSwitch } from "./theme-switch";

export type CabinetSection =
  | "dashboard"
  | "queue"
  | "analytics"
  | "rating"
  | "market"
  | "achievements"
  | "team"
  | "settings";

/** Пять разделов в меню. Рейтинг, аналитика и достижения — внутри обзора. */
export type NavSection = "dashboard" | "queue" | "market" | "team" | "settings";

const SECTIONS: { key: NavSection; href: string }[] = [
  { key: "dashboard", href: "/cabinet" },
  { key: "queue", href: "/cabinet/queue" },
  { key: "market", href: "/cabinet/market" },
  { key: "team", href: "/cabinet/team" },
  { key: "settings", href: "/cabinet/settings" },
];

/** Подстраницы обзора подсвечивают в меню сам обзор. */
const NAV_OF: Record<CabinetSection, NavSection> = {
  dashboard: "dashboard",
  analytics: "dashboard",
  rating: "dashboard",
  achievements: "dashboard",
  queue: "queue",
  market: "market",
  team: "team",
  settings: "settings",
};

/**
 * Кабинет: сайдбар с разделами слева, шапка с названием раздела и компанией сверху.
 * На узком экране сайдбар становится лентой из пяти значков, а служебные кнопки
 * шапки прячутся под одну кнопку меню: первый экран телефона нужен работе.
 */
export function CabinetShell({
  member,
  active,
  title,
  subtitle,
  audience,
  children,
}: {
  member: CabinetMember;
  active: CabinetSection;
  title?: string;
  subtitle?: string;
  /** Текущий срез по сегменту клиента. Не передан — контрол не показываем. */
  audience?: AudienceFilter;
  children: ReactNode;
}) {
  const t = useTranslations("cabinet");
  const tc = useTranslations("common");
  const locale = useLocale();
  const nav = NAV_OF[active];
  const company = (
    <div className="flex items-center gap-2.5 rounded-[10px] border border-line bg-surface px-3.5 py-2">
      <span
        aria-hidden
        className="grid size-7 shrink-0 place-items-center rounded-full bg-avatar text-xs font-semibold text-foreground"
      >
        {member.companyName.charAt(0)}
      </span>
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="truncate text-[13px] font-semibold">
          {member.companyName}
        </span>
        <span className="text-[11px] text-ink-faint">
          {t(`role.${member.role}`)}
        </span>
      </span>
    </div>
  );

  const actions = (tour: boolean) => (
    <>
      <Link
        href={`/company/${member.companySlug}`}
        className="pr rounded-[10px] px-3.5 py-2 font-semibold text-ink-soft hover:text-foreground lg:border lg:border-line lg:bg-surface"
      >
        {t("nav.publicPage")}
      </Link>
      <FeedbackButton tour={tour} />
      <ThemeSwitch
        hint={t("theme.hint")}
        labels={{ light: t("theme.light"), dark: t("theme.dark"), system: t("theme.system") }}
      />
      <LanguageSwitcher label={tc("switchLanguage")} />
      <form action={logoutAction}>
        <input type="hidden" name="locale" value={locale} />
        <button
          type="submit"
          className="pr rounded-[10px] px-3.5 py-2 font-semibold text-ink-soft hover:text-danger"
        >
          {t("nav.logout")}
        </button>
      </form>
    </>
  );

  return (
    <div className="cab flex min-h-dvh flex-1 flex-col bg-background text-foreground lg:flex-row">
      <nav className="flex shrink-0 flex-col gap-6 border-b border-line bg-surface p-2 lg:w-[220px] lg:border-b-0 lg:border-r lg:p-4">
        <Link
          href="/cabinet"
          className="hidden items-baseline gap-2 px-2 lg:flex"
        >
          <BrandLogo className="text-xl" />
        </Link>
        <CabinetNav
          sections={SECTIONS}
          active={nav}
          labels={Object.fromEntries(
            SECTIONS.map((s) => [s.key, t(`nav.${s.key}`)]),
          )}
        />
      </nav>

      <div className="flex min-w-0 flex-1 flex-col gap-4 p-3 lg:gap-5 lg:p-5">
        <header className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <div className="min-w-0 flex-1 lg:flex-none">
            <h1 className="h-page">
              {title ?? t(`nav.${nav}`)}
            </h1>
            {subtitle ? (
              <p className="mt-0.5 text-sm text-ink-soft">{subtitle}</p>
            ) : null}
          </div>

          {audience ? (
            <AudienceSwitch
              current={audience}
              hint={t("audience.hint")}
              labels={{
                all: t("audience.all"),
                retail: t("audience.retail"),
                business: t("audience.business"),
              }}
            />
          ) : null}

          {/* Телефон: компания видна, остальное — под кнопкой меню. */}
          <details className="relative shrink-0 lg:hidden">
            <summary
              data-tour="menu"
              className="pr grid size-11 cursor-pointer place-items-center rounded-[10px] border border-line bg-surface"
            >
              <svg
                viewBox="0 0 24 24"
                aria-hidden
                className="size-5"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.7}
                strokeLinecap="round"
              >
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
              <span className="sr-only">{t("nav.menu")}</span>
            </summary>
            <div className="absolute right-0 top-13 z-30 flex w-60 flex-col items-stretch gap-1 rounded-[12px] border border-line bg-surface p-3 text-sm shadow-raised">
              {company}
              {actions(false)}
            </div>
          </details>

          <div className="ml-auto hidden flex-wrap items-center gap-3 text-sm lg:flex">
            {company}
            {actions(true)}
          </div>
        </header>
        <main className="page flex flex-1 flex-col gap-4 lg:gap-5">
          {children}
        </main>
      </div>
      <RevealWatcher />
    </div>
  );
}

export function CabinetSkeleton() {
  return (
    <div className="cab flex min-h-dvh flex-1 bg-background" aria-hidden>
      <div className="hidden w-[220px] shrink-0 border-r border-line bg-surface lg:block" />
      <div className="flex flex-1 flex-col gap-5 p-5">
        <div className="sk h-10 w-56 rounded-[10px]" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="sk h-32 rounded-[12px]" />
          ))}
        </div>
        <div className="sk h-64 rounded-[12px]" />
      </div>
    </div>
  );
}
