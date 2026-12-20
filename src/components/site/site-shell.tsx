import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { BrandLogo } from "@/components/brand-logo";
import { LanguageSwitcher } from "@/components/language-switcher";
import { RevealWatcher } from "@/components/motion";
import { MobileTabs } from "@/components/site/mobile-tabs";
import { NavLink } from "@/components/site/nav-link";
import { TmaBridge } from "@/components/site/tma-bridge";
import { clientEnv } from "@/env";
import { Link } from "@/i18n/navigation";

/** Ссылка на бота: вторичный путь, отзыв можно оставить и в Telegram. null — имя бота не настроено. */
export function botStartUrl(): string | null {
  const bot = clientEnv.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME;
  return bot ? `https://t.me/${bot}?start=web` : null;
}

/** Пункты навигации в шапке — те же, что в таб-панели на телефоне. */
const NAV = [
  { href: "/banks", label: "nav.banks", also: ["/company"] },
  { href: "/feed", label: "nav.feed", also: ["/c"] },
  { href: "/business", label: "nav.business", also: [] },
] as const;

const STROKE = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

/** Шапка и подвал публичных страниц. hideComplain — на самих формах отзыва. */
export function SiteShell({ children, hideComplain }: { children: ReactNode; hideComplain?: boolean }) {
  const t = useTranslations("web");
  const tc = useTranslations("common");
  const locale = useLocale();

  return (
    <div className="relative flex flex-1 flex-col overflow-x-clip">
      <TmaBridge newHref={locale === "ru" ? "/ru/new" : "/new"} mainLabel={t("nav.complain")} homeLabel={t("tma.tabReviews")}
        chatLabel={t("tma.photoInChat")}
      />
      <header className="site-header sticky top-0 z-20 border-b border-line bg-surface">
        <div className="mx-auto flex h-[60px] w-full max-w-5xl items-center gap-5 px-4">
          <Link href="/" className="text-lg">
            <BrandLogo />
          </Link>
          <nav className="hidden items-center gap-5 text-sm md:flex">
            {NAV.map((item) => (
              <NavLink key={item.href} href={item.href} label={t(item.label)} also={[...item.also]} />
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Link
              href="/me"
              className="hidden text-sm text-ink-soft hover:text-foreground md:inline"
            >
              {t("nav.me")}
            </Link>
            <LanguageSwitcher label={tc("switchLanguage")} />
            {/* Поиск на телефоне заменяет собой всю навигацию в шапке. */}
            <Link
              href="/search"
              aria-label={t("nav.search")}
              className="pr grid size-9 place-items-center rounded-[10px] text-ink-soft hover:bg-surface-soft hover:text-foreground"
            >
              <svg viewBox="0 0 24 24" aria-hidden className="size-[18px]" {...STROKE}>
                <circle cx="11" cy="11" r="6.5" />
                <path d="m16 16 4.5 4.5" />
              </svg>
            </Link>
            {/* На телефоне ту же роль играет «+» в таб-панели, а в шапке кнопка переносилась на две строки. */}
            {hideComplain ? null : (
              <Link
                href="/new"
                className="pr hidden h-9 items-center whitespace-nowrap rounded-[10px] bg-primary px-3.5 text-sm font-semibold text-primary-ink md:inline-flex"
              >
                {t("nav.complain")}
              </Link>
            )}
          </div>
        </div>
      </header>
      <RevealWatcher />
      <main className="page mx-auto [overflow-wrap:break-word] flex w-full max-w-5xl flex-1 flex-col gap-9 px-4 py-5 pb-28 sm:gap-12 sm:py-9 md:pb-12">
        {children}
      </main>
      <MobileTabs
        labels={{ home: t("nav.home"), banks: t("nav.banks"), feed: t("nav.feed"), me: t("nav.me") }}
        writeLabel={t("nav.complain")}
      />
      <footer className="site-footer border-t border-line">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-6 text-sm text-ink-faint">
          <p className="max-w-[60ch] text-pretty">{t("footer")}</p>
          {/* Высота 44px: ссылки подвала — такие же цели касания, как всё остальное. */}
          <div className="-mx-2 flex flex-wrap items-center">
            {[
              { href: "/offer" as const, label: t("offer.footerLink") },
              { href: "/stats" as const, label: t("footerStats") },
              { href: "/business" as const, label: t("nav.business") },
            ].map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="flex min-h-11 items-center px-2 hover:text-foreground"
              >
                {link.label}
              </Link>
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
}

/** Нейтральный скелет для Suspense: без текстов и времени (детерминированный). */
export function BlockSkeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="flex flex-col gap-3" aria-hidden>
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="sk h-16 rounded-[10px]" style={{ animationDelay: `${i * 120}ms` }} />
      ))}
    </div>
  );
}
