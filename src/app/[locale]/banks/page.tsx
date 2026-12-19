import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import type { Locale } from "next-intl";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Chip } from "@/components/site/chip";
import { BlockSkeleton, SiteShell } from "@/components/site/site-shell";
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

  return (
    <SiteShell>
      <header className="in flex flex-col gap-3">
        <h1 className="h-page">{t("title")}</h1>
        <p className="lead-page max-w-2xl">{t("lead")}</p>
        <Link
          href="/new"
          className="pr inline-flex h-11 w-fit items-center rounded-full bg-primary px-5 text-sm font-bold text-primary-ink"
        >
          {t("complain")}
        </Link>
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
      col: "pu pu-2 bg-surface-soft",
      avatar: "size-12 sm:size-14",
      rank: 2,
    },
    {
      col: "pu bg-orchid",
      avatar: "size-14 sm:size-[68px]",
      rank: 1,
    },
    {
      col: "pu pu-3 bg-surface",
      avatar: "size-11 sm:size-[52px]",
      rank: 3,
    },
  ];
  /** Высота колонны — от балла, а не от места: одинаковый балл даёт одинаковый столбец. */
  const podiumHeight = (score: number) => `${Math.round(96 + Math.max(0, Math.min(100, score)) * 0.9)}px`;

  return (
    <>
      <nav
        aria-label={t("filterLabel")}
        className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <Chip href="/banks" active={!flag}>
          {t("all")}
        </Chip>
        {FILTERS.map((f) => (
          <Chip key={f} href={`/banks?flag=${f}`} active={flag === f}>
            {tf(f)}
          </Chip>
        ))}
      </nav>

      {podium === null ? (
        <p className="border-l-2 border-line pl-3 text-[15px] text-ink-soft">
          {t("podiumFew")}
        </p>
      ) : null}
      {podium ? (
        <section className="grid w-full max-w-xl grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_minmax(0,1fr)] items-end gap-1.5 border-b-2 border-foreground">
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
                style={{ height: podiumHeight(c.score) }}
                className={`flex w-full flex-col items-center justify-end rounded-t-xl p-3 text-center ${podiumStyle[i].col}`}
              >
                <span className="text-[26px] font-extrabold leading-none tracking-[-0.035em]">
                  {format.number(c.score, { maximumFractionDigits: 0 })}
                </span>
                <span className="text-[11.5px] font-bold">{t("scoreUnit")}</span>
                <span className="mt-1.5 text-[13px] font-bold">#{podiumStyle[i].rank}</span>
              </span>
            </Link>
          ))}
        </section>
      ) : null}

      <section className="grid gap-9 md:grid-cols-2 md:gap-12">
        <Panel title={t("bestTitle")} hint={t("bestHint")}>
          {best.length ? (
            <ol className="flex flex-col">
              {best.map((c, i) => (
                <li key={c.id} className="relative flex flex-col gap-2 border-t border-line py-2.5 first:border-t-0">
                  <div className="flex items-baseline gap-3">
                    <span className="w-5 flex-none text-sm font-bold tabular-nums text-ink-faint">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <Link href={`/company/${c.slug}`} className="block truncate font-bold after:absolute after:inset-0 hover:text-accent">
                        {c.name}
                      </Link>
                      <span className="block text-[13px] text-ink-soft">
                        {th("casesCount", { count: c.complaints })}
                        {hasEnoughCases(c.complaints)
                          ? `, ${th("resolvedShare", {
                              pct: format.number(c.resolved / c.complaints, { style: "percent" }),
                            })}`
                          : `, ${t("lowData")}`}
                      </span>
                    </span>
                    <span className="flex-none text-right leading-none">
                      <span className="block text-[22px] font-extrabold tracking-[-0.03em]">
                        {format.number(c.score, { maximumFractionDigits: 0 })}
                      </span>
                      <span className="text-[11px] font-bold text-ink-faint">{t("scoreUnit")}</span>
                    </span>
                  </div>
                  {/* Дорожку рисуем только когда есть что налить: пустая читается как «решено 0%». */}
                  {hasEnoughCases(c.complaints) ? (
                    <div className="ml-8 h-[3px] bg-white/10" aria-hidden>
                      <div
                        className="h-full bg-accent"
                        style={{ width: `${Math.round((c.resolved / c.complaints) * 100)}%` }}
                      />
                    </div>
                  ) : null}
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
                <li key={c.id} className="relative flex items-baseline gap-3 border-t border-line py-2.5 first:border-t-0">
                  <span className="min-w-0 flex-1">
                    <Link href={`/company/${c.slug}`} className="block truncate font-bold after:absolute after:inset-0 hover:text-accent">
                      {c.name}
                    </Link>
                    {c.medianWaitHours !== null ? (
                      <span className="block text-[13px] text-ink-soft">
                        {formatDurationWith(tu, c.medianWaitHours * HOUR_MS)}
                      </span>
                    ) : null}
                  </span>
                  <span className="flex-none whitespace-nowrap text-[15px] font-bold text-danger">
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

      <p className="border-l-2 border-line pl-3 text-[15px] text-ink-soft">
        <Link href="/stats" className="font-bold text-accent underline-offset-4 hover:underline">
          {t("methodTitle")}
        </Link>
        . {t("methodSub")}.
      </p>

      <section className="flex flex-col">
        <h2 className="border-t-2 border-foreground pt-2.5 text-xl font-extrabold tracking-[-0.025em]">
          {t("directory", { count: banks.length })}
        </h2>
        {/* Справочник — плотный список в колонках, как телефонная книга, а не плитки. */}
        <ul className="mt-1 grid grid-cols-1 gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
          {banks.map((b) => (
            <li key={b.slug} className="min-w-0 border-b border-line">
              <Link
                href={`/company/${b.slug}`}
                className="flex min-h-11 items-center gap-2.5 py-2 hover:text-accent"
              >
                {b.logoUrl ? (
                  // Внешний favicon-сервис, см. страницу компании.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={b.logoUrl} alt="" width={20} height={20} loading="lazy" className="size-5 flex-none rounded object-contain" />
                ) : (
                  <span className="size-5 flex-none rounded bg-surface-soft" />
                )}
                <span className="min-w-0 flex-1 truncate font-semibold">{b.name}</span>
                <span className="flex-none whitespace-nowrap text-[13px] text-ink-faint">{t("complaints", { count: b.complaints })}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function Panel({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <section className="flex h-fit min-w-0 flex-col">
      <div className="mb-2 border-t-2 border-foreground pt-2.5">
        <h2 className="text-xl font-extrabold tracking-[-0.025em]">{title}</h2>
        <p className="mt-1 text-pretty text-sm leading-snug text-ink-soft">{hint}</p>
      </div>
      {children}
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="py-2 text-[15px] text-ink-soft">{children}</p>;
}
