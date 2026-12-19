import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { BrandLogo } from "@/components/brand-logo";
import { LanguageSwitcher } from "@/components/language-switcher";
import { RevealWatcher } from "@/components/motion";
import { MobileTabs } from "@/components/site/mobile-tabs";
import { TmaBridge } from "@/components/site/tma-bridge";
import { clientEnv } from "@/env";
import { Link } from "@/i18n/navigation";

/** Ссылка на бота: вторичный путь, отзыв можно оставить и в Telegram. null — имя бота не настроено. */
export function botStartUrl(): string | null {
  const bot = clientEnv.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME;
  return bot ? `https://t.me/${bot}?start=web` : null;
}

/** Шапка и подвал публичных страниц. hideComplain — на самих формах отзыва. */
export function SiteShell({ children, hideComplain }: { children: ReactNode; hideComplain?: boolean }) {
  const t = useTranslations("web");
  const tc = useTranslations("common");
  const locale = useLocale();

  return (
    <div className="relative flex flex-1 flex-col overflow-x-clip">
      <TmaBridge newHref={locale === "ru" ? "/ru/new" : "/new"} mainLabel={t("nav.complain")} />
      {/* Орхидеевое свечение фона (RHome). */}
      <div
        aria-hidden
        className="glowb pointer-events-none absolute -left-32 -top-44 h-[520px] w-[560px] bg-[radial-gradient(closest-side,rgba(138,28,124,0.55),transparent)]"
      />
      <header className="site-header sticky top-0 z-20 border-b border-line bg-background/90 backdrop-blur">
        <div className="mx-auto flex w-full max-w-5xl items-center gap-4 px-4 py-3">
          <Link href="/" className="text-lg">
            <BrandLogo />
          </Link>
          <nav className="hidden items-center gap-4 text-sm font-medium text-stone-600 md:flex">
            <Link href="/banks" className="hover:text-stone-900">
              {t("nav.banks")}
            </Link>
            <Link href="/feed" className="hover:text-stone-900">
              {t("nav.feed")}
            </Link>
            <Link href="/search" className="hover:text-stone-900">
              {t("nav.search")}
            </Link>
            <Link href="/business" className="hover:text-stone-900">
              {t("nav.business")}
            </Link>
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <Link
              href="/me"
              className="hidden text-sm font-medium text-stone-600 hover:text-stone-900 md:inline"
            >
              {t("nav.me")}
            </Link>
            <LanguageSwitcher label={tc("switchLanguage")} />
            {hideComplain ? null : (
              <Link
                href="/new"
                className="pr hidden rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-ink md:inline-block"
              >
                {t("nav.complain")}
              </Link>
            )}
          </div>
        </div>
      </header>
      <RevealWatcher />
      <main className="page mx-auto flex w-full max-w-5xl flex-1 flex-col gap-10 px-4 py-6 pb-28 sm:gap-14 sm:py-12 md:pb-12">
        {children}
      </main>
      <MobileTabs
        labels={{ home: t("nav.home"), banks: t("nav.banks"), feed: t("nav.feed"), me: t("nav.me") }}
        writeLabel={t("nav.complain")}
      />
      <footer className="site-footer border-t border-line">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-6 text-sm text-stone-500">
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
                className="flex min-h-11 items-center px-2 hover:text-stone-900"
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
        <div key={i} className="sk h-16 rounded-2xl" style={{ animationDelay: `${i * 120}ms` }} />
      ))}
    </div>
  );
}
