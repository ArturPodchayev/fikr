import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import type { Locale } from "next-intl";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { BlockSkeleton, botStartUrl, SiteShell } from "@/components/site/site-shell";
import { Link } from "@/i18n/navigation";
import { formatDurationWith, HOUR_MS } from "@/lib/duration";
import { getRatings, listCompanies } from "@/server/public/stats";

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
      <header className="flex flex-col gap-3">
        <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
        <p className="max-w-2xl text-stone-600">{t("lead")}</p>
        {bot ? (
          <a
            href={bot}
            className="w-fit rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white transition hover:opacity-95"
          >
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
  const [{ best, silent }, banks, t, tf, tu, format] = await Promise.all([
    getRatings(10, filter),
    listCompanies(filter),
    getTranslations("web.banks"),
    getTranslations("web.company.flags"),
    getTranslations("web.units"),
    getFormatter(),
  ]);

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

      <section className="grid gap-6 md:grid-cols-2">
        <Panel title={t("bestTitle")} hint={t("bestHint")}>
          {best.length ? (
            <ol className="flex flex-col divide-y divide-stone-100">
              {best.map((c, i) => (
                <li key={c.id} className="flex items-center gap-3 py-2.5">
                  <span className="w-5 text-sm font-semibold text-stone-400">{i + 1}</span>
                  <Link href={`/company/${c.slug}`} className="flex-1 font-medium hover:text-brand">
                    {c.name}
                  </Link>
                  <span className="text-sm text-stone-500">
                    {format.number(c.resolved / c.complaints, { style: "percent" })}
                  </span>
                  <span className="w-14 rounded-lg bg-emerald-50 px-2 py-0.5 text-center text-sm font-semibold tabular-nums text-emerald-700">
                    {format.number(c.score, { maximumFractionDigits: 0 })}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <Empty>{t("ratingEmpty")}</Empty>
          )}
        </Panel>
        <Panel title={t("silentTitle")} hint={t("silentHint")}>
          {silent.length ? (
            <ol className="flex flex-col divide-y divide-stone-100">
              {silent.map((c) => (
                <li key={c.id} className="flex items-center gap-3 py-2.5">
                  <Link href={`/company/${c.slug}`} className="flex-1 font-medium hover:text-brand">
                    {c.name}
                  </Link>
                  <span className="text-sm font-semibold text-rose-700">
                    {t("unanswered", { count: c.unanswered })}
                  </span>
                  {c.medianWaitHours !== null ? (
                    <span className="w-24 text-right text-xs text-stone-500">
                      {formatDurationWith(tu, c.medianWaitHours * HOUR_MS)}
                    </span>
                  ) : null}
                </li>
              ))}
            </ol>
          ) : (
            <Empty>{best.length ? t("silentEmpty") : t("ratingEmpty")}</Empty>
          )}
        </Panel>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">{t("directory", { count: banks.length })}</h2>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {banks.map((b) => (
            <li key={b.slug}>
              <Link
                href={`/company/${b.slug}`}
                className="flex items-center gap-3 rounded-xl border border-stone-200 bg-white p-3 transition hover:border-stone-300"
              >
                {b.logoUrl ? (
                  // Внешний favicon-сервис, см. страницу компании.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={b.logoUrl} alt="" width={28} height={28} loading="lazy" className="h-7 w-7 rounded-md object-contain" />
                ) : (
                  <span className="h-7 w-7 rounded-md bg-stone-100" />
                )}
                <span className="flex-1 font-medium">{b.name}</span>
                <span className="text-xs tabular-nums text-stone-400">{t("complaints", { count: b.complaints })}</span>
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
      className={`rounded-full border px-3 py-1 text-sm font-medium transition ${
        active ? "border-brand bg-brand text-white" : "border-stone-300 text-stone-700 hover:border-stone-400"
      }`}
    >
      {children}
    </Link>
  );
}

function Panel({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white p-5">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="text-sm text-stone-500">{hint}</p>
      </div>
      {children}
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-stone-500">{children}</p>;
}
