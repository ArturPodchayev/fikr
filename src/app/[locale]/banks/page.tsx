import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import type { Locale } from "next-intl";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { BlockSkeleton, botStartUrl, SiteShell } from "@/components/site/site-shell";
import { Link } from "@/i18n/navigation";
import { formatDurationWith, HOUR_MS } from "@/lib/duration";
import { getRatings, listCompanies } from "@/server/public/stats";
import { hasEnoughCases } from "@/server/ratings/score";

/** Фильтры страницы — подмножество бейджей банков. */
const FILTERS = ["state", "digital", "foreign"] as const;
type Filter = (typeof FILTERS)[number];

function parseFilter(value: string | string[] | undefined): Filter | undefined {
  const v = Array.isArray(value) ? value[0] : value;
  return FILTERS.find((f) => f === v);
}

export default async function BanksPage({ params, searchParams }: PageProps<"/[locale]/banks">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const t = await getTranslations("web.banks");
  const bot = botStartUrl();

  return (
    <SiteShell>
      <header className="in flex flex-col gap-3">
        <h1 className="text-3xl font-extrabold tracking-[-0.03em]">{t("title")}</h1>
        <p className="max-w-2xl text-pretty text-ink-soft">{t("lead")}</p>
        {bot ? (
          <a href={bot} className="pr w-fit rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-primary-ink">
            {t("complain")} →
          </a>
        ) : null}
      </header>
      <Suspense fallback={<BlockSkeleton lines={6} />}>
        <BankRatings searchParams={searchParams} />
      </Suspense>
    </SiteShell>
  );
}

async function BankRatings({ searchParams }: { searchParams: PageProps<"/[locale]/banks">["searchParams"] }) {
  await connection();
  const flag = parseFilter((await searchParams).flag);
  const filter = { category: "bank", flag };
  const [{ best, silent }, banks, t, th, tf, tu, format] = await Promise.all([
    getRatings(10, filter),
    listCompanies(filter),
    getTranslations("web.banks"),
    getTranslations("web.home"),
    getTranslations("web.company.flags"),
    getTranslations("web.units"),
    getFormatter(),
  ]);
  const podium = best.length >= 3 ? [best[1], best[0], best[2]] : null;
  const podiumStyle = [
    {
      col: "pu pu-2 h-[120px] bg-white/10 sm:h-[150px]",
      avatar: "size-12 shadow-[0_0_0_3px_var(--ink-faint)] sm:size-14",
      rank: 2,
    },
    {
      col: "pu h-[156px] bg-gradient-to-b from-[#c04bb0] via-orchid to-[#3b0f3a] sm:h-[190px]",
      avatar: "size-14 shadow-[0_0_0_3px_var(--accent)] sm:size-[68px]",
      rank: 1,
    },
    {
      col: "pu pu-3 h-[100px] bg-white/[0.07] sm:h-[124px]",
      avatar: "size-11 shadow-[0_0_0_3px_var(--orchid)] sm:size-[52px]",
      rank: 3,
    },
  ];

  return (
    <>
      <nav className="flex flex-wrap gap-2" aria-label={t("filterLabel")}>
        <Chip href="/banks" active={!flag}>
          {t("all")}
        </Chip>
        {FILTERS.map((f) => (
          <Chip key={f} href={`/banks?flag=${f}`} active={flag === f}>
            {tf(f)}
          </Chip>
        ))}
      </nav>

      {podium ? (
        <section className="mx-auto grid w-full max-w-xl grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_minmax(0,1fr)] items-end gap-2">
          {podium.map((c, i) => (
            <Link key={c.id} href={`/company/${c.slug}`} className="pr flex min-w-0 flex-col items-center gap-2">
              <span
                aria-hidden
                className={`grid flex-none place-items-center rounded-full bg-petal font-extrabold text-primary-ink ${podiumStyle[i].avatar}`}
              >
                {c.name.charAt(0)}
              </span>
              <span className="max-w-full truncate text-center text-[13.5px] font-bold leading-tight">
                {c.name}
              </span>
              <span
                className={`flex w-full flex-col items-center justify-end rounded-t-3xl rounded-b-[10px] p-3 text-center ${podiumStyle[i].col}`}
              >
                <span className="text-[26px] font-extrabold leading-none tracking-[-0.03em] tabular-nums">
                  {format.number(c.score, { maximumFractionDigits: 0 })}
                </span>
                <span className="text-[11.5px] font-bold opacity-85">{t("scoreUnit")}</span>
                <span className="mt-1.5 text-[13px] font-bold opacity-75">#{podiumStyle[i].rank}</span>
              </span>
            </Link>
          ))}
        </section>
      ) : null}

      <section className="grid gap-6 md:grid-cols-2">
        <Panel title={t("bestTitle")} hint={t("bestHint")}>
          {best.length ? (
            <ol className="flex flex-col">
              {best.map((c, i) => (
                <li key={c.id} className="flex flex-col gap-2.5 border-t border-line py-3 first:border-t-0">
                  <div className="flex items-center gap-3">
                    <span className="w-5 text-center text-[15px] font-bold tabular-nums text-ink-faint">
                      {i + 1}
                    </span>
                    <span
                      aria-hidden
                      className="grid size-10 flex-none place-items-center rounded-full bg-surface-soft font-extrabold"
                    >
                      {c.name.charAt(0)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <Link href={`/company/${c.slug}`} className="block truncate font-semibold hover:text-accent">
                        {c.name}
                      </Link>
                      <span className="text-[12.5px] text-ink-faint">
                        {th("casesCount", { count: c.complaints })}
                        {hasEnoughCases(c.complaints)
                          ? ` · ${th("resolvedShare", {
                              pct: format.number(c.resolved / c.complaints, { style: "percent" }),
                            })}`
                          : ` · ${t("lowData")}`}
                      </span>
                    </span>
                    <span className="text-xl font-extrabold tabular-nums tracking-[-0.03em]">
                      {format.number(c.score, { maximumFractionDigits: 0 })}
                    </span>
                  </div>
                  <div className="ml-8 h-1.5 overflow-hidden rounded-[3px] bg-white/10" aria-hidden>
                    {hasEnoughCases(c.complaints) ? (
                      <div
                        className="grow h-full rounded-[3px] bg-gradient-to-r from-orchid to-accent"
                        style={{ width: `${Math.round((c.resolved / c.complaints) * 100)}%` }}
                      />
                    ) : null}
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <Empty>{t("ratingEmpty")}</Empty>
          )}
        </Panel>
        <Panel title={t("silentTitle")} hint={t("silentHint")}>
          {silent.length ? (
            <ol className="flex flex-col">
              {silent.map((c) => (
                <li key={c.id} className="flex items-center gap-3 border-t border-line py-3 first:border-t-0">
                  <span
                    aria-hidden
                    className="grid size-10 flex-none place-items-center rounded-full bg-surface-soft font-extrabold text-ink-soft"
                  >
                    {c.name.charAt(0)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <Link href={`/company/${c.slug}`} className="block truncate font-semibold hover:text-accent">
                      {c.name}
                    </Link>
                    {c.medianWaitHours !== null ? (
                      <span className="text-[12.5px] text-ink-faint">
                        {formatDurationWith(tu, c.medianWaitHours * HOUR_MS)}
                      </span>
                    ) : null}
                  </span>
                  <span className="whitespace-nowrap text-sm font-bold text-danger">
                    {t("unanswered", { count: c.unanswered })}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <Empty>{best.length ? t("silentEmpty") : t("ratingEmpty")}</Empty>
          )}
        </Panel>
      </section>

      <div className="flex items-center gap-3 rounded-3xl bg-surface p-4">
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden className="flex-none text-accent">
          <path d="M4 4h16v16H4zM8 9h8M8 13h8M8 17h5" stroke="currentColor" strokeWidth="2" fill="none" />
        </svg>
        <p className="min-w-0 flex-1">
          <span className="block text-[15px] font-bold">{t("methodTitle")}</span>
          <span className="text-[12.5px] text-ink-soft">{t("methodSub")}</span>
        </p>
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="text-[22px] font-extrabold tracking-[-0.03em]">{t("directory", { count: banks.length })}</h2>
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {banks.map((b) => (
            <li key={b.slug} className="min-w-0">
              <Link
                href={`/company/${b.slug}`}
                className="flex items-center gap-3 rounded-2xl bg-surface p-3 transition duration-150 hover:bg-surface-soft"
              >
                {b.logoUrl ? (
                  // Внешний favicon-сервис, см. страницу компании.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={b.logoUrl} alt="" width={28} height={28} loading="lazy" className="h-7 w-7 rounded-full object-contain" />
                ) : (
                  <span className="h-7 w-7 rounded-full bg-surface-soft" />
                )}
                <span className="flex-1 truncate font-semibold">{b.name}</span>
                <span className="whitespace-nowrap text-xs tabular-nums text-ink-faint">{t("complaints", { count: b.complaints })}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function Chip({ href, active, children }: { href: string; active: boolean; children: ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`pr rounded-full px-3.5 py-1.5 text-sm font-bold transition ${
        active ? "bg-primary text-primary-ink" : "bg-white/[0.08] text-foreground hover:bg-white/[0.14]"
      }`}
    >
      {children}
    </Link>
  );
}

function Panel({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <section className="flex h-fit flex-col gap-3 rounded-3xl border border-line bg-surface p-5">
      <div>
        <h2 className="text-lg font-bold tracking-[-0.02em]">{title}</h2>
        <p className="mt-0.5 text-sm text-ink-faint">{hint}</p>
      </div>
      {children}
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-stone-500">{children}</p>;
}
