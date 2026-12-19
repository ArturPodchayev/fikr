import { Suspense, type CSSProperties } from "react";
import { notFound } from "next/navigation";
import { keptShare } from "@/server/ai/promise";
import { hasEnoughCases } from "@/server/ratings/score";
import { requestNow } from "@/server/public/time";
import type { Locale } from "next-intl";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { ComplaintCard } from "@/components/site/complaint-card";
import { CountUp } from "@/components/motion";
import { BlockSkeleton, SiteShell } from "@/components/site/site-shell";
import { Link } from "@/i18n/navigation";
import { formatDurationWith, HOUR_MS } from "@/lib/duration";
import { listPublicComplaints } from "@/server/public/complaints";
import { getCompanyStats, getRatings } from "@/server/public/stats";
import { getPublicCompanyMetrics } from "@/server/cabinet/dashboard";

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
  const [{ items }, { best }, metrics] = await Promise.all([
    listPublicComplaints({ companyId: stats.id, perPage: 20 }),
    // Тот же рейтинг, что на /banks: кольцо Haq и место в категории.
    getRatings(999, { category: stats.categorySlug }),
    // Свежие показатели за 30 дней — те же формулы, что в кабинете компании.
    getPublicCompanyMetrics(stats.id, stats.categoryId),
  ]);
  const rankIdx = best.findIndex((b) => b.id === stats.id);
  const ranked = rankIdx >= 0 ? { place: rankIdx + 1, score: best[rankIdx].score } : null;

  const t = await getTranslations("web.company");
  const th = await getTranslations("web.home");
  const tu = await getTranslations("web.units");
  const format = await getFormatter();
  const none = t("noData");
  // Описания из открытых данных пока только на русском.
  const description = locale === "ru" ? stats.descriptionRu : (stats.descriptionUz ?? stats.descriptionRu);

  // Три главные доли — ответ на вопрос «держит ли банк слово», остальное — справка.
  const kept = keptShare(stats.promisesKept, stats.promisesBroken);
  const low = !hasEnoughCases(stats.complaints);
  const primary: { label: string; share: number | null; low?: boolean }[] = [
    { label: t("resolvedShare"), share: stats.complaints ? stats.resolved / stats.complaints : null, low },
    { label: t("keptShare"), share: kept, low },
    {
      label: t("substantiveShare"),
      share: stats.checkedReplies ? stats.substantiveReplies / stats.checkedReplies : null,
    },
  ];
  const secondary = [
    { label: t("complaints"), value: format.number(stats.complaints) },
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

  // Облегчённый набор кабинета: доли и скорость за 30 дней и темы недели.
  const recent: { label: string; value: string | null }[] = [
    {
      label: t("answeredShare"),
      value: metrics.answeredShare.value === null ? null : format.number(metrics.answeredShare.value, { style: "percent" }),
    },
    {
      label: t("resolvedByClients"),
      value: metrics.resolvedShare.value === null ? null : format.number(metrics.resolvedShare.value, { style: "percent" }),
    },
    {
      label: t("firstResponse"),
      value:
        metrics.firstResponse.value === null
          ? null
          : formatDurationWith(tu, metrics.firstResponse.value * HOUR_MS),
    },
  ];
  const topics = metrics.topics.map((tp) => ({
    key: tp.slug ?? "none",
    name: (locale === "ru" ? tp.nameRu : tp.nameUz) || t("noTopic"),
    count: tp.count,
  }));
  const topicMax = Math.max(...topics.map((tp) => tp.count), 1);

  return (
    <SiteShell>
      <header className="in flex items-center gap-4">
        {stats.logoUrl ? (
          // Внешний favicon-сервис: next/image потребовал бы remotePatterns ради 64px картинки.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={stats.logoUrl}
            alt=""
            width={60}
            height={60}
            className="size-[60px] shrink-0 rounded-full border border-line bg-surface object-contain p-2"
          />
        ) : (
          <span
            aria-hidden
            className="grid size-[60px] flex-none place-items-center rounded-full bg-petal text-2xl font-extrabold text-primary-ink"
          >
            {stats.name.charAt(0)}
          </span>
        )}
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-[28px] font-extrabold leading-[1.05] tracking-[-0.03em]">{stats.name}</h1>
          <p className="text-[13.5px] text-ink-soft">
            {locale === "ru" ? stats.categoryRu : stats.categoryUz}
            {stats.legalName ? ` · ${stats.legalName}` : ""}
          </p>
          {stats.flags.length || stats.website ? (
            <div className="mt-1 flex flex-wrap items-center gap-2">
              {stats.flags.map((flag) => (
                <span
                  key={flag}
                  className="glass rounded-full px-2.5 py-0.5 text-xs font-semibold text-ink-soft"
                >
                  {isFlag(flag) ? t(`flags.${flag}`) : flag}
                </span>
              ))}
              {stats.website ? (
                <a
                  href={stats.website}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="text-sm font-semibold text-accent hover:underline"
                >
                  {stats.website.replace(/^https?:\/\//, "").replace(/\/$/, "")} ↗
                </a>
              ) : null}
            </div>
          ) : null}
        </div>
      </header>

      {ranked ? (
        <section className="in in-d1 flex items-center gap-5 sm:gap-7">
          <span
            role="img"
            aria-label={`${t("indexLabel")}: ${format.number(ranked.score, { maximumFractionDigits: 0 })} / 100`}
            className="relative size-[148px] flex-none"
          >
            <svg width="148" height="148" viewBox="0 0 148 148" aria-hidden>
              <circle cx="74" cy="74" r="64" fill="none" stroke="rgba(255,255,255,.08)" strokeWidth="14" />
              <circle
                className="ring"
                cx="74"
                cy="74"
                r="64"
                fill="none"
                stroke="url(#haqgr)"
                strokeWidth="14"
                strokeLinecap="round"
                transform="rotate(-90 74 74)"
                style={{ "--len": "402", "--off": String(Math.round(402 * (1 - ranked.score / 100))) } as CSSProperties}
              />
              <defs>
                <linearGradient id="haqgr" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#E9A9DE" />
                  <stop offset="1" stopColor="#8A1C7C" />
                </linearGradient>
              </defs>
            </svg>
            <span className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-[44px] font-extrabold leading-none tracking-[-0.03em] tabular-nums">
                <CountUp
                  value={ranked.score}
                  text={format.number(ranked.score, { maximumFractionDigits: 0 })}
                  locale={locale}
                  options={{ maximumFractionDigits: 0 }}
                />
              </span>
              <span className="text-xs font-bold text-ink-faint">{t("indexCaption")}</span>
            </span>
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xl font-extrabold leading-tight tracking-[-0.02em]">
              {t("rankIn", { n: ranked.place })}
            </p>
            <p className="mt-1 text-[13px] text-ink-soft">{th("casesCount", { count: stats.complaints })}</p>
            {low ? <p className="mt-1 text-[13px] font-semibold text-warn">{t("lowData")}</p> : null}
          </div>
        </section>
      ) : null}

      {description ? <p className="max-w-3xl text-pretty text-ink-soft">{description}</p> : null}

      <dl className="in in-d2 grid grid-cols-3 gap-2">
        {primary.map((tile, i) => (
          <div
            key={tile.label}
            style={{ "--i": i } as CSSProperties}
            className="rz st lift glass flex flex-col-reverse rounded-[20px] p-3 sm:p-4"
          >
            <dt className="mt-1.5 text-xs text-ink-soft">{tile.label}</dt>
            <dd className="text-xl font-extrabold leading-none tabular-nums tracking-[-0.03em] sm:text-2xl">
              {tile.low ? (
                <span className="text-sm font-semibold text-ink-faint">{t("lowData")}</span>
              ) : tile.share === null ? (
                none
              ) : (
                format.number(tile.share, { style: "percent" })
              )}
            </dd>
          </div>
        ))}
      </dl>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {secondary.map((tile, i) => (
          <div
            key={tile.label}
            style={{ "--i": i } as CSSProperties}
            className="rz st lift flex flex-col-reverse rounded-[20px] bg-surface p-3.5"
          >
            <dt className="mt-0.5 text-xs text-ink-soft">{tile.label}</dt>
            <dd className="text-lg font-bold tabular-nums tracking-[-0.02em]">{tile.value}</dd>
          </div>
        ))}
      </dl>

      <section className="flex flex-col gap-3">
        <h2 className="text-[22px] font-extrabold tracking-[-0.03em]">{t("last30")}</h2>
        <dl className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {recent.map((tile, i) => (
            <div
              key={tile.label}
              style={{ "--i": i } as CSSProperties}
              className="rv st lift flex flex-col-reverse rounded-[20px] bg-surface p-4"
            >
              <dt className="mt-1 text-xs text-ink-soft">{tile.label}</dt>
              <dd className="text-2xl font-extrabold leading-none tabular-nums tracking-[-0.03em]">
                {tile.value === null ? (
                  <span className="text-sm font-semibold text-ink-faint">{t("lowData")}</span>
                ) : (
                  tile.value
                )}
              </dd>
            </div>
          ))}
        </dl>
        {topics.length ? (
          <>
            <h3 className="mt-2 text-sm font-bold text-ink-soft">{t("weekTopics")}</h3>
            <ul className="flex flex-col gap-2">
            {topics.map((tp) => (
              <li
                key={tp.key}
                style={{ "--i": tp.count } as CSSProperties}
                className="rv st flex items-center gap-3 rounded-[20px] bg-surface px-4 py-3"
              >
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{tp.name}</span>
                <span
                  aria-hidden
                  className="grow h-2 rounded-full bg-brand-strong"
                  style={{ width: `${Math.round((tp.count / topicMax) * 40) + 8}%` }}
                />
                <span className="w-8 text-right text-sm font-extrabold tabular-nums">{tp.count}</span>
              </li>
            ))}
            </ul>
          </>
        ) : null}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-[22px] font-extrabold tracking-[-0.03em]">{t("recent")}</h2>
        {items.length ? (
          items.map((c, i) => (
            <ComplaintCard key={c.number} complaint={c} now={now} showCompany={false} index={i} />
          ))
        ) : (
          <div className="flex flex-col items-center gap-3 rounded-3xl border border-dashed border-stone-300 p-8 text-center">
            <p className="text-ink-soft">{t("emptyFirst")}</p>
            <Link href="/new" className="pr rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-primary-ink">
              {t("emptyCta")} →
            </Link>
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
