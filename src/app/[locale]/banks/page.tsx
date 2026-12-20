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
      <header className="flex flex-col gap-3">
        <h1 className="h-page">{t("title")}</h1>
        <p className="lead-page max-w-2xl">{t("lead")}</p>
        <Link
          href="/new"
          className="pr inline-flex h-11 w-fit items-center rounded-[10px] bg-primary px-5 text-sm font-semibold text-primary-ink"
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
  const [{ best, silent }, banks, t, tf, tu, format] = await Promise.all([
    getRatings(10, filter),
    listCompanies(filter),
    getTranslations("web.banks"),
    getTranslations("web.company.flags"),
    getTranslations("web.units"),
    getFormatter(),
  ]);
  /** Места получают только банки, у которых долям уже можно верить. */
  const ranked = best.filter((c) => hasEnoughCases(c.complaints));
  /** Остальные с отзывами — ниже таблицы, без мест: справочник знает всех, не только top-N. */
  const collecting = banks.filter((b) => b.complaints > 0 && !hasEnoughCases(b.complaints));
  const pct = (part: number, whole: number) => format.number(part / whole, { style: "percent" });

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

      <div className="grid gap-9 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-12">
        <div className="flex min-w-0 flex-col gap-9">
          <section className="flex min-w-0 flex-col">
            <Rule title={t("bestTitle")} hint={t("bestHint")} />
            {ranked.length ? (
              <table className="w-full border-collapse text-[15px]">
                <thead>
                  <tr className="border-b border-line text-left text-[11.5px] font-semibold uppercase tracking-wide text-ink-faint">
                    <th scope="col" className="w-7 py-2 font-semibold">
                      {t("colRank")}
                    </th>
                    <th scope="col" className="py-2 font-semibold">
                      {t("colBank")}
                    </th>
                    <th scope="col" className="py-2 pl-3 text-right font-semibold">
                      {t("scoreUnit")}
                    </th>
                    <th scope="col" className="hidden py-2 pl-3 text-right font-semibold sm:table-cell">
                      {t("colResolved")}
                    </th>
                    <th scope="col" className="hidden py-2 pl-3 text-right font-semibold sm:table-cell">
                      {t("colMedian")}
                    </th>
                    <th scope="col" className="py-2 pl-3 text-right font-semibold">
                      {t("colReviews")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {ranked.map((c, i) => (
                    <tr key={c.id} className="border-b border-line align-top">
                      <td data-num className="py-2.5 text-sm font-semibold tabular-nums text-ink-faint">
                        {i + 1}
                      </td>
                      <td className="min-w-0 py-2.5">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            aria-hidden
                            className="grid size-7 flex-none place-items-center rounded-full bg-avatar text-[13px] font-semibold text-foreground"
                          >
                            {c.name.charAt(0)}
                          </span>
                          <Link
                            href={`/company/${c.slug}`}
                            className="min-w-0 flex-1 truncate font-semibold hover:text-accent"
                          >
                            {c.name}
                          </Link>
                        </div>
                        {/* Полоска индекса: у лидера — орхидея, у остальных нейтральная линейка. */}
                        <div className="ml-[38px] mt-1.5 h-[3px] bg-surface-soft" aria-hidden>
                          <div
                            className={`h-full ${i === 0 ? "bg-accent" : "bg-line-strong"}`}
                            style={{ width: `${Math.round(Math.max(0, Math.min(100, c.score)))}%` }}
                          />
                        </div>
                      </td>
                      <td
                        data-num
                        className={`py-2.5 pl-3 text-right font-semibold tabular-nums ${i === 0 ? "text-accent" : ""}`}
                      >
                        {format.number(c.score, { maximumFractionDigits: 0 })}
                      </td>
                      <td data-num className="hidden py-2.5 pl-3 text-right tabular-nums sm:table-cell">
                        {pct(c.resolved, c.complaints)}
                      </td>
                      <td className="hidden py-2.5 pl-3 text-right tabular-nums sm:table-cell">
                        {c.medianResponseHours === null ? (
                          <span className="text-ink-faint">{t("lowData")}</span>
                        ) : (
                          formatDurationWith(tu, c.medianResponseHours * HOUR_MS)
                        )}
                      </td>
                      <td data-num className="py-2.5 pl-3 text-right tabular-nums text-ink-soft">
                        {format.number(c.complaints)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              /*
               * Отзывы есть, но ни у кого не набралось на место — это не
               * «рейтинга ещё нет», а «копим данные»: так и пишем.
               */
              <Empty>{collecting.length ? t("collectingHint") : t("ratingEmpty")}</Empty>
            )}
          </section>

          {collecting.length ? (
            <section className="flex min-w-0 flex-col">
              <Rule title={t("collectingTitle")} hint={t("collectingHint")} />
              <ul className="mt-1 flex flex-wrap gap-2">
                {collecting.map((b) => (
                  <li key={b.slug}>
                    <Link
                      href={`/company/${b.slug}`}
                      className="inline-flex items-center gap-2 rounded-full bg-surface-soft px-3 py-1.5 text-[13px] text-ink-soft hover:text-accent"
                    >
                      <span className="font-semibold text-foreground">{b.name}</span>
                      {t("complaints", { count: b.complaints })}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>

        <aside className="flex min-w-0 flex-col gap-9">
          <section className="flex min-w-0 flex-col">
            <Rule title={t("silentTitle")} hint={t("silentHint")} />
            {silent.length ? (
              <ul className="mt-1 flex flex-col gap-1.5">
                {silent.map((c) => (
                  <li key={c.id}>
                    <Link
                      href={`/company/${c.slug}`}
                      className="flex min-h-11 items-center justify-between gap-3 rounded-[10px] bg-danger-soft px-3 py-2"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{c.name}</span>
                        {c.medianWaitHours !== null ? (
                          <span className="block text-[12.5px] text-ink-soft">
                            {formatDurationWith(tu, c.medianWaitHours * HOUR_MS)}
                          </span>
                        ) : null}
                      </span>
                      <span className="flex-none whitespace-nowrap text-[13px] font-semibold tabular-nums text-danger">
                        {t("unanswered", { count: c.unanswered })}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>{ranked.length ? t("silentEmpty") : t("ratingEmpty")}</Empty>
            )}
          </section>

          <p className="border-l-2 border-line-strong pl-3 text-[14px] text-ink-soft">
            <Link href="/stats" className="font-semibold text-accent underline-offset-4 hover:underline">
              {t("methodTitle")}
            </Link>
            . {t("methodSub")}.
          </p>
        </aside>
      </div>

      <section className="flex flex-col">
        <h2 className="border-t-2 border-foreground pt-2.5 text-[17px] font-semibold tracking-[-0.02em]">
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

/** Линейка раздела: `border-t-2 border-foreground`, заголовок 17/600, серая подпись. */
function Rule({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="mb-2 border-t-2 border-foreground pt-2.5">
      <h2 className="text-[17px] font-semibold tracking-[-0.02em]">{title}</h2>
      <p className="mt-1 text-pretty text-[13px] leading-snug text-ink-faint">{hint}</p>
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="py-2 text-[15px] text-ink-soft">{children}</p>;
}
