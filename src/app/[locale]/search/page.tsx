import { Suspense } from "react";
import { connection } from "next/server";
import type { Locale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CompanySearchForm } from "@/components/site/company-search-form";
import { BlockSkeleton, botStartUrl, SiteShell } from "@/components/site/site-shell";
import { Link } from "@/i18n/navigation";
import { getCatalog, searchCompanies } from "@/server/companies/catalog";

export default async function SearchPage({ params, searchParams }: PageProps<"/[locale]/search">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const t = await getTranslations("web.search");

  return (
    <SiteShell>
      <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
      <Suspense fallback={<BlockSkeleton lines={3} />}>
        <Results searchParams={searchParams} />
      </Suspense>
    </SiteShell>
  );
}

async function Results({ searchParams }: { searchParams: PageProps<"/[locale]/search">["searchParams"] }) {
  const raw = (await searchParams).q;
  const q = (Array.isArray(raw) ? raw[0] : raw)?.trim().slice(0, 100) ?? "";
  await connection();
  const t = await getTranslations("web.search");
  const bot = botStartUrl();
  const results = q.length >= 2 ? searchCompanies(q, await getCatalog(), 20) : [];

  return (
    <div className="flex flex-col gap-4">
      <CompanySearchForm defaultValue={q} />
      {q.length < 2 ? (
        <p className="text-stone-500">{t("hint")}</p>
      ) : results.length ? (
        <ul className="divide-y divide-stone-100 rounded-2xl border border-line bg-surface shadow-card">
          {results.map((c) => (
            <li key={c.id}>
              <Link
                href={`/company/${c.slug}`}
                className="flex items-center justify-between px-4 py-3 font-medium hover:bg-stone-50"
              >
                {c.name}
                <span aria-hidden className="text-stone-400">→</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-col items-start gap-3 rounded-2xl border border-line bg-surface p-5 shadow-card">
          <p className="text-ink-soft">{t("empty", { query: q })}</p>
          <p className="text-sm text-ink-faint">{t("emptyCta")}</p>
          {bot ? (
            <Link
              href="/new"
              className="rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-strong"
            >
              {t("emptyCtaButton")} →
            </Link>
          ) : null}
        </div>
      )}
    </div>
  );
}
