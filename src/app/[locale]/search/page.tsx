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
      <h1 className="h-page">{t("title")}</h1>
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
        <p className="text-ink-soft">{t("hint")}</p>
      ) : results.length ? (
        // Результаты — линованный список, а не стопка карточек.
        <ul className="flex flex-col border-t-2 border-foreground">
          {results.map((c) => (
            <li key={c.id} className="border-b border-line">
              <Link
                href={`/company/${c.slug}`}
                className="flex min-h-11 items-center px-1 py-3 font-semibold hover:text-accent"
              >
                {c.name}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-col items-start gap-3 rounded-[10px] border border-line bg-surface p-5">
          <p className="text-ink-soft">{t("empty", { query: q })}</p>
          <p className="text-sm text-ink-faint">{t("emptyCta")}</p>
          {bot ? (
            <Link
              href="/new"
              className="pr inline-flex h-11 items-center rounded-[10px] bg-primary px-5 text-sm font-semibold text-primary-ink"
            >
              {t("emptyCtaButton")}
            </Link>
          ) : null}
        </div>
      )}
    </div>
  );
}
