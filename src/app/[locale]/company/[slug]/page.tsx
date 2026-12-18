import { Suspense } from "react";
import { notFound } from "next/navigation";
import { keptShare } from "@/server/ai/promise";
import { requestNow } from "@/server/public/time";
import type { Locale } from "next-intl";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { ComplaintCard } from "@/components/site/complaint-card";
import { BlockSkeleton, botStartUrl, SiteShell } from "@/components/site/site-shell";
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
  const bot = botStartUrl();
  // Описания из открытых данных пока только на русском.
  const description = locale === "ru" ? stats.descriptionRu : (stats.descriptionUz ?? stats.descriptionRu);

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
    {
      label: t("substantiveShare"),
      value: stats.checkedReplies
        ? format.number(stats.substantiveReplies / stats.checkedReplies, { style: "percent" })
        : none,
    },
    {
      label: t("keptShare"),
      value: (() => {
        const share = keptShare(stats.promisesKept, stats.promisesBroken);
        return share === null ? none : format.number(share, { style: "percent" });
      })(),
    },
    { label: t("karma"), value: format.number(stats.karma) },
  ];

  return (
    <SiteShell>
      <header className="flex items-start gap-4">
        {stats.logoUrl ? (
          // Внешний favicon-сервис: next/image потребовал бы remotePatterns ради 64px картинки.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={stats.logoUrl}
            alt=""
            width={56}
            height={56}
            className="h-14 w-14 shrink-0 rounded-2xl border border-stone-200 bg-white object-contain p-1.5"
          />
        ) : null}
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-sm text-stone-500">{locale === "ru" ? stats.categoryRu : stats.categoryUz}</p>
          <h1 className="text-3xl font-bold tracking-tight">{stats.name}</h1>
          {stats.legalName ? <p className="text-sm text-stone-500">{stats.legalName}</p> : null}
          {stats.flags.length || stats.website ? (
            <div className="mt-1 flex flex-wrap items-center gap-2">
              {stats.flags.map((flag) => (
                <span
                  key={flag}
                  className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-700"
                >
                  {isFlag(flag) ? t(`flags.${flag}`) : flag}
                </span>
              ))}
              {stats.website ? (
                <a
                  href={stats.website}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="text-sm font-medium text-brand hover:underline"
                >
                  {stats.website.replace(/^https?:\/\//, "").replace(/\/$/, "")} ↗
                </a>
              ) : null}
            </div>
          ) : null}
        </div>
      </header>
      {description ? <p className="max-w-3xl text-stone-600">{description}</p> : null}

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
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-stone-300 p-8 text-center">
            <p className="text-stone-600">{t("emptyFirst")}</p>
            {bot ? (
              <a
                href={bot}
                className="rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white transition hover:opacity-95"
              >
                {t("emptyCta")} →
              </a>
            ) : null}
          </div>
        )}
      </section>
    </SiteShell>
  );
}

const FLAGS = ["state", "systemic", "digital", "foreign", "islamic"] as const;
function isFlag(flag: string): flag is (typeof FLAGS)[number] {
  return (FLAGS as readonly string[]).includes(flag);
}
