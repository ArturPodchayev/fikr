import { Suspense, type CSSProperties } from "react";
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
    // Тот же рейтинг, что на /banks: кольцо Haq и место в категории.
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

  // Итог сверху: доля отзывов с ответом за 30 дней — число, которое компания меняет сама.
  const answeredShare = metrics.answeredShare.value;

  const pct = (v: number | null) =>
    v === null ? null : format.number(v, { style: "percent" });
  const hours = (v: number | null) =>
    v === null ? null : formatDurationWith(tu, v * HOUR_MS);

  // Справка под раскрытием: один токен пустоты на все строки — t("lowData").
  const details: { label: string; value: string | null }[] = [
    { label: t("complaints"), value: format.number(stats.complaints) },
    {
      label: t("resolvedShare"),
      value: low
        ? null
        : pct(stats.complaints ? stats.resolved / stats.complaints : null),
    },
    { label: t("keptShare"), value: low ? null : pct(kept) },
    {
      label: t("substantiveShare"),
      value: pct(
        stats.checkedReplies
          ? stats.substantiveReplies / stats.checkedReplies
          : null,
      ),
    },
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

  return (
    <SiteShell>
      <header className="in flex items-center gap-4">
        <CompanyLogo src={stats.logoUrl} name={stats.name} />
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="h-page">{stats.name}</h1>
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
                  {stats.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}{" "}
                  ↗
                </a>
              ) : null}
            </div>
          ) : null}
        </div>
      </header>

      {ranked ? (
        <section className="in in-d1 flex flex-col gap-5 sm:flex-row sm:items-center sm:gap-7">
          <span
            role="img"
            aria-label={`${t("indexLabel")}: ${format.number(ranked.score, { maximumFractionDigits: 0 })} / 100`}
            className="relative size-[148px] flex-none"
          >
            <svg width="148" height="148" viewBox="0 0 148 148" aria-hidden>
              <circle
                cx="74"
                cy="74"
                r="64"
                fill="none"
                stroke="rgba(255,255,255,.08)"
                strokeWidth="14"
              />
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
                style={
                  {
                    "--len": "402",
                    "--off": String(Math.round(402 * (1 - ranked.score / 100))),
                  } as CSSProperties
                }
              />
              <defs>
                <linearGradient id="haqgr" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#E9A9DE" />
                  <stop offset="1" stopColor="#8A1C7C" />
                </linearGradient>
              </defs>
            </svg>
            {/* Без CountUp: балл пересчитывается, пока отзыв ждёт ответа, и анимация
                выдавала бы нестабильное число за окончательное. */}
            <span className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-[44px] font-extrabold leading-none tracking-[-0.035em]">
                {format.number(ranked.score, { maximumFractionDigits: 0 })}
              </span>
              <span className="text-xs font-bold text-ink-faint">
                {t("indexCaption")}
              </span>
            </span>
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <div>
              <p className="text-xl font-extrabold leading-tight tracking-[-0.02em]">
                {t("indexLabel")}
              </p>
              <p className="mt-0.5 text-[13px] text-ink-soft">
                {t("rankIn", { n: ranked.place })} ·{" "}
                {th("casesCount", { count: stats.complaints })}
              </p>
              <p className="mt-1 text-[13px] text-ink-faint">
                {t("indexLive")}
              </p>
              <Link
                href="/stats"
                className="mt-1 inline-block text-[13px] font-bold text-accent hover:underline"
              >
                {t("indexHow")} →
              </Link>
            </div>
            {/* Итог в двух числах, которые компания может изменить своими руками.
                Когда обоих нет, две пустые ячейки заменяет одна честная строка. */}
            {answeredShare === null && stats.medianResponseHours === null ? (
              <p className="border-t border-line pt-3 text-sm text-ink-soft">
                {lowNote}
              </p>
            ) : (
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-line pt-3">
                <div className="min-w-0">
                  <dt className="text-[13px] text-ink-faint">
                    {t("summaryAnswered")}
                  </dt>
                  <dd className="text-2xl font-extrabold tracking-[-0.02em]">
                    {answeredShare === null ? (
                      <span className="text-sm font-semibold text-ink-faint">
                        {t("lowData")}
                      </span>
                    ) : (
                      format.number(answeredShare, { style: "percent" })
                    )}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[13px] text-ink-faint">
                    {t("summaryTime")}
                  </dt>
                  <dd className="text-2xl font-extrabold tracking-[-0.02em]">
                    {stats.medianResponseHours === null ? (
                      <span className="text-sm font-semibold text-ink-faint">
                        {t("lowData")}
                      </span>
                    ) : (
                      formatDurationWith(
                        tu,
                        stats.medianResponseHours * HOUR_MS,
                      )
                    )}
                  </dd>
                </div>
              </dl>
            )}
          </div>
        </section>
      ) : null}

      {/* Дверь для самой компании: она приходит сюда по ссылке на свою страницу. */}
      <aside className="in in-d2 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-5 py-4">
        <div className="min-w-0">
          <p className="font-bold">{t("ownerTitle", { name: stats.name })}</p>
          <p className="text-sm text-ink-soft">{t("ownerLead")}</p>
        </div>
        <Link
          href="/business#request"
          className="pr inline-flex h-11 flex-none items-center rounded-full bg-surface-soft px-5 text-sm font-bold hover:bg-white/[0.14]"
        >
          {t("ownerCta")} →
        </Link>
      </aside>

      {description ? (
        <p className="max-w-3xl text-pretty text-ink-soft">{description}</p>
      ) : null}

      {/*
       * Подробные показатели убраны под раскрытие: при двух отзывах десять плиток
       * «мало данных» подряд читаются как обвинение без доказательств.
       */}
      <details className="in in-d3 group rounded-2xl border border-line bg-surface">
        <summary className="pr flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0">
            <span className="block font-bold">{t("detailsOpen")}</span>
            <span className="block text-sm text-ink-soft">
              {t("detailsHint")}
            </span>
          </span>
          <span
            aria-hidden
            className="flex-none text-ink-faint transition group-open:rotate-180"
          >
            <svg viewBox="0 0 16 16" fill="none" className="size-4">
              <path
                d="m3.5 6 4.5 4.5L12.5 6"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
        </summary>
        <div className="flex flex-col gap-4 border-t border-line px-5 py-5">
          {low ? (
            <p className="text-sm font-semibold text-warn">{lowNote}</p>
          ) : null}
          <dl className="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-3">
            {details.map((tile) => (
              <div key={tile.label} className="min-w-0">
                <dt className="text-[13px] text-ink-faint">{tile.label}</dt>
                <dd className="mt-0.5 text-xl font-extrabold tabular-nums tracking-[-0.02em]">
                  {tile.value === null ? (
                    <span className="text-sm font-semibold text-ink-faint">
                      {t("lowData")}
                    </span>
                  ) : (
                    tile.value
                  )}
                </dd>
              </div>
            ))}
          </dl>
          {topics.length ? (
            <div className="flex flex-col gap-2 border-t border-line pt-4">
              <h3 className="text-sm font-bold text-ink-soft">
                {t("weekTopics")}
              </h3>
              <ul className="flex flex-col gap-2.5">
                {topics.map((tp, i) => (
                  <li
                    key={tp.key}
                    style={{ "--i": i } as CSSProperties}
                    className="st flex flex-col gap-1"
                  >
                    <span className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="min-w-0 truncate font-semibold">
                        {tp.name}
                      </span>
                      <span className="flex-none font-extrabold tabular-nums">
                        {tp.count}
                      </span>
                    </span>
                    {/* Ширина — доля от самой частой темы, 0..100%. */}
                    <span
                      aria-hidden
                      className="h-1.5 overflow-hidden rounded-full bg-white/10"
                    >
                      <span
                        className="grow block h-full rounded-full bg-gradient-to-r from-orchid to-accent"
                        style={{
                          width: `${Math.round((tp.count / topicMax) * 100)}%`,
                        }}
                      />
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </details>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-[22px] font-extrabold tracking-[-0.03em]">
            {t("recent")}
          </h2>
          <Link
            href={`/new?company=${encodeURIComponent(stats.slug)}`}
            className="text-sm font-bold text-accent hover:underline"
          >
            {t("writeCta")} →
          </Link>
        </div>
        {items.length ? (
          items.map((c, i) => (
            <ComplaintCard
              key={c.number}
              complaint={c}
              now={now}
              showCompany={false}
              index={i}
            />
          ))
        ) : (
          <div className="flex flex-col items-start gap-3 rounded-3xl border border-line bg-surface p-8">
            <p className="text-ink-soft">{t("emptyFirst")}</p>
            <Link
              href={`/new?company=${encodeURIComponent(stats.slug)}`}
              className="pr inline-flex h-11 items-center rounded-full bg-primary px-5 text-sm font-bold text-primary-ink"
            >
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
