import { Suspense } from "react";
import { notFound } from "next/navigation";
import { keptShare } from "@/server/ai/promise";
import { hasEnoughCases } from "@/server/ratings/score";
import { requestNow } from "@/server/public/time";
import type { Locale } from "next-intl";
import {
  getFormatter,
  getTranslations,
  setRequestLocale,
} from "next-intl/server";
import { ComplaintCard } from "@/components/site/complaint-card";
import { CompanyLogo } from "@/components/site/company-logo";
import { BlockSkeleton, SiteShell } from "@/components/site/site-shell";
import { Link } from "@/i18n/navigation";
import { formatDurationWith, HOUR_MS } from "@/lib/duration";
import { listPublicComplaints } from "@/server/public/complaints";
import { getCompanyStats, getRatings } from "@/server/public/stats";
import { getPublicCompanyMetrics } from "@/server/cabinet/dashboard";

export default function CompanyPage({
  params,
}: PageProps<"/[locale]/company/[slug]">) {
  return (
    <Suspense fallback={<BlockSkeleton lines={4} />}>
      <Company params={params} />
    </Suspense>
  );
}

/** Медиана по отрасли: пустые значения не считаем, иначе база врёт. */
function median(values: (number | null)[]): number | null {
  const v = values.filter((x): x is number => x !== null).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 === 1 ? v[mid]! : (v[mid - 1]! + v[mid]!) / 2;
}

async function Company({
  params,
}: {
  params: PageProps<"/[locale]/company/[slug]">["params"];
}) {
  const { locale, slug } = await params;
  setRequestLocale(locale as Locale);
  const now = await requestNow();

  const stats = await getCompanyStats(decodeURIComponent(slug));
  if (!stats) notFound();
  const [{ items }, { best }, metrics] = await Promise.all([
    listPublicComplaints({ companyId: stats.id, perPage: 20 }),
    // Тот же рейтинг, что на /banks: место в категории и база «рынок».
    getRatings(999, { category: stats.categorySlug }),
    // Свежие показатели за 30 дней — те же формулы, что в кабинете компании.
    getPublicCompanyMetrics(stats.id, stats.categoryId),
  ]);
  const rankIdx = best.findIndex((b) => b.id === stats.id);
  const ranked =
    rankIdx >= 0 ? { place: rankIdx + 1, score: best[rankIdx].score } : null;

  const t = await getTranslations("web.company");
  const th = await getTranslations("web.home");
  const tu = await getTranslations("web.units");
  const tm = await getTranslations("cabinet.market");
  const format = await getFormatter();
  // Описания из открытых данных пока только на русском.
  const description =
    locale === "ru"
      ? stats.descriptionRu
      : (stats.descriptionUz ?? stats.descriptionRu);

  const kept = keptShare(stats.promisesKept, stats.promisesBroken);
  const low = !hasEnoughCases(stats.complaints);
  // Пока отзывов меньше трёх, показатели ничего не значат — говорим это прямо,
  // одним текстом вместо десяти плиток «мало данных».
  const lowNote = stats.complaints
    ? t("fewReviews", { count: stats.complaints })
    : t("noReviewsYet");

  const pct = (v: number | null) =>
    v === null ? null : format.number(v, { style: "percent" });
  const hours = (v: number | null) =>
    v === null ? null : formatDurationWith(tu, v * HOUR_MS);
  const score = (v: number | null) =>
    v === null ? null : format.number(v, { maximumFractionDigits: 0 });

  // База «рынок …» — медиана по компаниям отрасли, у которых отзывов хватает.
  const peers = best.filter((b) => hasEnoughCases(b.complaints));
  const market = {
    index: median(peers.map((p) => p.score)),
    resolved: median(
      peers.map((p) => (p.complaints ? p.resolved / p.complaints : null)),
    ),
    response: median(peers.map((p) => p.medianResponseHours)),
    kept: median(peers.map((p) => keptShare(p.promisesKept, p.promisesBroken))),
  };

  // Четыре показателя сверху: у каждого под числом серая засечка рынка.
  const kpis: {
    label: string;
    value: string | null;
    base: string | null;
    accent?: boolean;
  }[] = [
    {
      label: t("indexLabel"),
      value: ranked ? score(ranked.score) : null,
      base: score(market.index),
      accent: true,
    },
    {
      label: t("resolvedShare"),
      value: low
        ? null
        : pct(stats.complaints ? stats.resolved / stats.complaints : null),
      base: pct(market.resolved),
    },
    {
      label: t("medianResponse"),
      value: hours(stats.medianResponseHours),
      base: hours(market.response),
    },
    { label: t("keptShare"), value: low ? null : pct(kept), base: pct(market.kept) },
  ];

  // Справка под раскрытием: один токен пустоты на все строки — t("lowData").
  const details: { label: string; value: string | null }[] = [
    { label: t("complaints"), value: format.number(stats.complaints) },
    { label: t("answeredShare"), value: pct(metrics.answeredShare.value) },
    { label: t("resolvedByClients"), value: pct(metrics.resolvedShare.value) },
    { label: t("firstResponse"), value: hours(metrics.firstResponse.value) },
    {
      label: t("avgRating"),
      value:
        stats.avgRating === null
          ? null
          : `${format.number(stats.avgRating, { maximumFractionDigits: 1 })} / 5`,
    },
    {
      label: t("karma"),
      value: stats.complaints ? format.number(stats.karma) : null,
    },
  ];
  const topics = metrics.topics.map((tp) => ({
    key: tp.slug ?? "none",
    name: (locale === "ru" ? tp.nameRu : tp.nameUz) || t("noTopic"),
    count: tp.count,
  }));
  const topicMax = Math.max(...topics.map((tp) => tp.count), 1);
  // Ответы компании: доля «по делу» среди проверенных AI. Без проверок — пусто.
  const substantive = stats.checkedReplies
    ? stats.substantiveReplies / stats.checkedReplies
    : null;

  return (
    <SiteShell>
      <header className="flex items-center gap-4">
        <CompanyLogo src={stats.logoUrl} name={stats.name} size={64} />
        <div className="flex min-w-0 flex-col gap-1.5">
          <h1 className="h-page">{stats.name}</h1>
          <p className="text-pretty text-sm text-ink-soft">
            {[locale === "ru" ? stats.categoryRu : stats.categoryUz, stats.legalName]
              .filter(Boolean)
              .join(", ")}
          </p>
          {stats.website ? (
            <a
              href={stats.website}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="w-fit text-sm font-semibold text-accent underline-offset-4 hover:underline"
            >
              {stats.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}
            </a>
          ) : null}
        </div>
      </header>

      {/* Теги-флаги — только рамкой: это справка, а не статус. */}
      {stats.flags.length ? (
        <ul className="-mt-2 flex flex-wrap gap-2">
          {stats.flags.map((flag) => (
            <li
              key={flag}
              className="rounded-full border border-line-strong px-2.5 py-1 text-[13px] text-ink-soft"
            >
              {isFlag(flag) ? t(`flags.${flag}`) : flag}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start lg:gap-x-10">
        <div className="flex min-w-0 flex-col gap-8">
          <section className="flex flex-col">
            <SectionHead title={t("last30")} hint={t("indexLive")} />
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {kpis.map((kpi) => (
                <div
                  key={kpi.label}
                  className="flex min-w-0 flex-col gap-0.5 rounded-[10px] border border-line bg-surface px-3.5 py-3"
                >
                  <dt className="text-[13px] leading-tight text-ink-faint">{kpi.label}</dt>
                  <dd
                    className={`text-[22px] font-semibold leading-none tracking-[-0.02em] ${
                      kpi.accent ? "text-accent" : ""
                    }`}
                  >
                    {kpi.value === null ? (
                      <span className="text-[15px] font-normal text-ink-faint">
                        {t("lowData")}
                      </span>
                    ) : (
                      kpi.value
                    )}
                  </dd>
                  {/*
                   * Засечка рынка: число компании само по себе ничего не говорит.
                   * Когда рынок не посчитан, строки нет вовсе — два «мало данных»
                   * подряд выглядят как ошибка вёрстки.
                   */}
                  {kpi.base === null ? null : (
                    <dd className="text-[13px] leading-tight text-ink-faint">
                      {tm("marketMedian", { value: kpi.base })}
                    </dd>
                  )}
                </div>
              ))}
            </dl>
            <p className="mt-2.5 flex flex-wrap items-baseline gap-x-2 text-[13px] text-ink-faint">
              {ranked ? <span>{t("rankIn", { n: ranked.place })}</span> : null}
              <span>{th("casesCount", { count: stats.complaints })}</span>
              <Link
                href="/stats"
                className="font-semibold text-accent underline-offset-4 hover:underline"
              >
                {t("indexHow")}
              </Link>
            </p>
            {low ? <p className="mt-1.5 text-[13px] text-ink-soft">{lowNote}</p> : null}
          </section>

          {description ? (
            <p className="max-w-[72ch] text-pretty text-ink-soft">{description}</p>
          ) : null}

          {/*
           * Подробные показатели убраны под раскрытие: при двух отзывах десять строк
           * «мало данных» подряд читаются как обвинение без доказательств.
           */}
          <details className="group rounded-[10px] border border-line bg-surface">
            <summary className="pr flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4">
              <span className="min-w-0">
                <span className="block font-semibold">{t("detailsOpen")}</span>
                <span className="block text-[13px] text-ink-faint">{t("detailsHint")}</span>
              </span>
              <span
                aria-hidden
                className="flex-none text-ink-faint transition group-open:rotate-180"
              >
                <svg viewBox="0 0 16 16" fill="none" className="size-4">
                  <path
                    d="m3.5 6 4.5 4.5L12.5 6"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
            </summary>
            <dl className="flex flex-col border-t border-line px-5 py-1">
              {details.map((row) => (
                <div
                  key={row.label}
                  className="flex items-baseline justify-between gap-4 border-b border-line py-2.5 last:border-b-0"
                >
                  <dt className="min-w-0 text-[15px] text-ink-soft">{row.label}</dt>
                  <dd className="flex-none font-semibold">
                    {row.value === null ? (
                      <span className="font-normal text-ink-faint">{t("lowData")}</span>
                    ) : (
                      row.value
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </details>

          <section className="flex flex-col">
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-3 border-t-2 border-foreground pt-2.5">
              <h2 className="text-xl font-semibold tracking-[-0.02em]">{t("recent")}</h2>
              <Link
                href={`/new?company=${encodeURIComponent(stats.slug)}`}
                className="text-[13px] font-semibold text-accent underline-offset-4 hover:underline"
              >
                {t("writeCta")}
              </Link>
            </div>
            {items.length ? (
              <div className="flex flex-col">
                {items.map((c, i) => (
                  <ComplaintCard
                    key={c.number}
                    complaint={c}
                    now={now}
                    showCompany={false}
                    index={i}
                  />
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-start gap-3 py-3">
                <p className="text-ink-soft">{t("emptyFirst")}</p>
                <Link
                  href={`/new?company=${encodeURIComponent(stats.slug)}`}
                  className="pr inline-flex h-11 items-center rounded-[10px] bg-primary px-5 text-sm font-semibold text-primary-ink"
                >
                  {t("emptyCta")}
                </Link>
              </div>
            )}
          </section>
        </div>

        <div className="flex min-w-0 flex-col gap-8 lg:pt-1">
          {topics.length ? (
            <section className="flex flex-col">
              <SectionHead title={t("weekTopics")} />
              <ul className="flex flex-col gap-2.5">
                {topics.map((tp) => (
                  <li key={tp.key} className="flex flex-col gap-1">
                    <span className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="min-w-0 truncate">{tp.name}</span>
                      <span className="flex-none font-semibold">{tp.count}</span>
                    </span>
                    {/* Ширина — доля от самой частой темы, 0..100%. */}
                    <span aria-hidden className="block h-[3px] bg-line">
                      <span
                        className="block h-full bg-line-strong"
                        style={{ width: `${Math.round((tp.count / topicMax) * 100)}%` }}
                      />
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className="flex flex-col">
            <SectionHead title={t("substantiveShare")} />
            {substantive === null ? (
              <p className="py-1 text-[15px] text-ink-faint">{t("lowData")}</p>
            ) : (
              <>
                <p className="text-[22px] font-semibold leading-none tracking-[-0.02em]">
                  {format.number(substantive, { style: "percent" })}
                </p>
                <span aria-hidden className="mt-2 block h-[3px] bg-line">
                  <span
                    className="block h-full bg-line-strong"
                    style={{ width: `${Math.round(substantive * 100)}%` }}
                  />
                </span>
                <p className="mt-2 text-[13px] text-ink-faint">
                  {th("casesCount", { count: stats.checkedReplies })}
                </p>
              </>
            )}
          </section>

          {/* Дверь для самой компании: она приходит сюда по ссылке на свою страницу.
              Единственная рамка-«панель» на странице — так и задумано. */}
          <aside className="flex flex-col gap-3 rounded-[10px] border border-line bg-surface px-4 py-3.5">
            <div className="min-w-0">
              <p className="font-semibold">{t("ownerTitle", { name: stats.name })}</p>
              <p className="text-sm text-ink-soft">{t("ownerLead")}</p>
            </div>
            <Link
              href="/business#request"
              className="pr inline-flex h-11 w-fit flex-none items-center rounded-[10px] border border-line-strong bg-surface px-5 text-sm font-semibold"
            >
              {t("ownerCta")}
            </Link>
          </aside>
        </div>
      </div>
    </SiteShell>
  );
}

/** Заголовок раздела на линейке: тот же приём, что на главной. */
function SectionHead({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="mb-2 border-t-2 border-foreground pt-2.5">
      <h2 className="text-[17px] font-semibold tracking-[-0.02em]">{title}</h2>
      {hint ? (
        <p className="mt-1 text-pretty text-[13px] leading-snug text-ink-faint">{hint}</p>
      ) : null}
    </div>
  );
}

const FLAGS = ["state", "systemic", "digital", "foreign", "islamic"] as const;
function isFlag(flag: string): flag is (typeof FLAGS)[number] {
  return (FLAGS as readonly string[]).includes(flag);
}
