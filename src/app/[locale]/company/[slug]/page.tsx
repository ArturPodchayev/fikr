import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requestNow } from "@/server/public/time";
import type { Locale } from "next-intl";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { ComplaintCard } from "@/components/site/complaint-card";
import { BlockSkeleton, SiteShell } from "@/components/site/site-shell";
import { formatDurationWith, HOUR_MS } from "@/lib/duration";
import { listPublicComplaints } from "@/server/public/complaints";
import { getCompanyStats } from "@/server/public/stats";

export default function CompanyPage({ params }: PageProps<"/[locale]/company/[slug]">) {
  return (
    <Suspense fallback={<BlockSkeleton lines={4} />}>
      <Company params={params} />
    </Suspense>
  );
}

async function Company({ params }: { params: PageProps<"/[locale]/company/[slug]">["params"] }) {
  const { locale, slug } = await params;
  setRequestLocale(locale as Locale);
  const now = await requestNow();

  const stats = await getCompanyStats(decodeURIComponent(slug));
  if (!stats) notFound();
  const { items } = await listPublicComplaints({ companyId: stats.id, perPage: 20 });

  const t = await getTranslations("web.company");
  const tu = await getTranslations("web.units");
  const format = await getFormatter();
  const none = t("noData");

  const tiles = [
    { label: t("complaints"), value: format.number(stats.complaints) },
    {
      label: t("resolvedShare"),
      value: stats.complaints
        ? format.number(stats.resolved / stats.complaints, { style: "percent" })
        : none,
    },
    {
      label: t("medianResponse"),
      value:
        stats.medianResponseHours === null
          ? none
          : formatDurationWith(tu, stats.medianResponseHours * HOUR_MS),
    },
    {
      label: t("avgRating"),
      value:
        stats.avgRating === null
          ? none
          : `${format.number(stats.avgRating, { maximumFractionDigits: 1 })} / 5`,
    },
    { label: t("karma"), value: format.number(stats.karma) },
  ];

  return (
    <SiteShell>
      <header className="flex flex-col gap-1">
        <p className="text-sm text-stone-500">{locale === "ru" ? stats.categoryRu : stats.categoryUz}</p>
        <h1 className="text-3xl font-bold tracking-tight">{stats.name}</h1>
      </header>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {tiles.map((tile) => (
          <div key={tile.label} className="rounded-2xl border border-stone-200 bg-white p-4">
            <dt className="text-xs text-stone-500">{tile.label}</dt>
            <dd className="mt-1 text-xl font-semibold tabular-nums">{tile.value}</dd>
          </div>
        ))}
      </dl>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t("recent")}</h2>
        {items.length ? (
          items.map((c) => <ComplaintCard key={c.number} complaint={c} now={now} showCompany={false} />)
        ) : (
          <p className="rounded-2xl border border-dashed border-stone-300 p-6 text-center text-stone-500">
            {t("empty")}
          </p>
        )}
      </section>
    </SiteShell>
  );
}
