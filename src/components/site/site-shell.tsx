import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { LanguageSwitcher } from "@/components/language-switcher";
import { TmaBridge } from "@/components/site/tma-bridge";
import { clientEnv } from "@/env";
import { Link } from "@/i18n/navigation";

/** Ссылка на бота: жалоба подаётся в Telegram. null — имя бота не настроено. */
export function botStartUrl(): string | null {
  const bot = clientEnv.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME;
  return bot ? `https://t.me/${bot}?start=web` : null;
}

/** Шапка и подвал публичных страниц. */
export function SiteShell({ children }: { children: ReactNode }) {
  const t = useTranslations("web");
  const tc = useTranslations("common");
  const bot = botStartUrl();

  return (
    <div className="flex flex-1 flex-col">
      <TmaBridge botUrl={bot} mainLabel={t("nav.complain")} />
      <header className="site-header sticky top-0 z-20 border-b border-line bg-background/90 backdrop-blur">
        <div className="mx-auto flex w-full max-w-5xl items-center gap-4 px-4 py-3">
          <Link href="/" className="text-lg font-bold tracking-tight">
            fikr<span className="text-brand">.uz</span>
          </Link>
          <nav className="flex items-center gap-4 text-sm font-medium text-stone-600">
            <Link href="/banks" className="hover:text-stone-900">
              {t("nav.banks")}
            </Link>
            <Link href="/feed" className="hover:text-stone-900">
              {t("nav.feed")}
            </Link>
            <Link href="/search" className="hidden hover:text-stone-900 sm:inline">
              {t("nav.search")}
            </Link>
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <Link href="/me" className="text-sm font-medium text-stone-600 hover:text-stone-900">
              {t("nav.me")}
            </Link>
            <LanguageSwitcher label={tc("switchLanguage")} />
            {bot ? (
              <a
                href={bot}
                className="rounded-lg bg-brand px-3 py-1.5 text-sm font-semibold text-white hover:opacity-90"
              >
                {t("nav.complain")}
              </a>
            ) : null}
          </div>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-10 px-4 py-6 sm:gap-14 sm:py-12">
        {children}
      </main>
      <footer className="site-footer border-t border-line">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-6 text-sm text-stone-500">
          <p>{t("footer")}</p>
          <Link href="/stats" className="hover:text-stone-900">
            {t("footerStats")}
          </Link>
        </div>
      </footer>
    </div>
  );
}

/** Нейтральный скелет для Suspense: без текстов и времени (детерминированный). */
export function BlockSkeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="flex animate-pulse flex-col gap-3" aria-hidden>
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="h-16 rounded-2xl bg-stone-200/60" />
      ))}
    </div>
  );
}
