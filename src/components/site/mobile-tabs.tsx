"use client";

import { Link, usePathname } from "@/i18n/navigation";

type Tab = { href: "/" | "/banks" | "/feed" | "/me"; label: string; icon: React.ReactNode };

const stroke = { fill: "none", strokeWidth: 2.2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** Плавающие вкладки снизу на мобильных (RHome): Главная · Рейтинг · + · Лента · Я. */
export function MobileTabs({
  labels,
  writeLabel,
}: {
  labels: { home: string; banks: string; feed: string; me: string };
  writeLabel: string;
}) {
  const pathname = usePathname();
  const tabs: Tab[] = [
    {
      href: "/",
      label: labels.home,
      icon: (
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
          <path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" stroke="currentColor" {...stroke} />
        </svg>
      ),
    },
    {
      href: "/banks",
      label: labels.banks,
      icon: (
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
          <path d="M5 20V10M12 20V4M19 20v-7" stroke="currentColor" {...stroke} />
        </svg>
      ),
    },
    {
      href: "/feed",
      label: labels.feed,
      icon: (
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
          <path d="M3 12h4l2-6 4 12 2-6h6" stroke="currentColor" {...stroke} />
        </svg>
      ),
    },
    {
      href: "/me",
      label: labels.me,
      icon: (
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
          <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0" stroke="currentColor" {...stroke} />
        </svg>
      ),
    },
  ];
  const [home, banks, feed, me] = tabs;

  return (
    <nav className="site-tabs fixed inset-x-3 bottom-4 z-30 flex h-16 items-center rounded-[32px] border border-line bg-surface/85 px-1.5 backdrop-blur-xl md:hidden">
      <TabLink tab={home} active={pathname === "/"} />
      <TabLink
        tab={banks}
        active={pathname.startsWith("/banks") || pathname.startsWith("/company") || pathname.startsWith("/search")}
      />
      <Link
        href="/new"
        aria-label={writeLabel}
        aria-current={pathname.startsWith("/new") ? "page" : undefined}
        className="pr mx-1 grid size-[52px] flex-none place-items-center rounded-full bg-primary shadow-[0_8px_24px_rgba(138,28,124,0.55)]"
      >
        <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden>
          <path d="M12 5v14M5 12h14" stroke="var(--primary-ink)" strokeWidth="2.8" strokeLinecap="round" />
        </svg>
      </Link>
      <TabLink tab={feed} active={pathname.startsWith("/feed") || pathname.startsWith("/c/")} />
      <TabLink tab={me} active={pathname.startsWith("/me")} />
    </nav>
  );
}

function TabLink({ tab, active }: { tab: Tab; active: boolean }) {
  return (
    <Link
      href={tab.href}
      aria-current={active ? "page" : undefined}
      className={`flex h-[52px] flex-1 flex-col items-center justify-center gap-0.5 rounded-[26px] text-[11px] font-bold ${
        active ? "bg-brand-soft text-foreground" : "text-ink-soft"
      }`}
    >
      {tab.icon}
      {tab.label}
    </Link>
  );
}
