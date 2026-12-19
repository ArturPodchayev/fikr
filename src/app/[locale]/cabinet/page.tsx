import { Suspense, type CSSProperties } from "react";
import { connection } from "next/server";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import {
  AchievementBadge,
  HowCounted,
  KpiCard,
  LevelShield,
  ProgressBar,
  RankDonut,
  TopicBars,
  TrendBadge,
  type GoodWhen,
  type TopicBarView,
} from "@/components/cabinet/dashboard-cards";
import { CardsDashboard } from "@/components/cabinet/cards-dashboard";
import { CabinetShell, CabinetSkeleton } from "@/components/cabinet/shell";
import { CountUp } from "@/components/motion";
import { Link } from "@/i18n/navigation";
import { formatDurationWith, HOUR_MS } from "@/lib/duration";
import { cardSystemOf } from "@/server/cabinet/cards";
import { getCompanyDashboard, type Metric } from "@/server/cabinet/dashboard";
import { defaultSegment, getMarketPlaque } from "@/server/cabinet/market";
import { OLD_CASE_DAYS } from "@/server/cabinet/metrics";
import { requireMember, toLocale } from "./guard";

type Props = PageProps<"/[locale]/cabinet">;

export default function DashboardPage(props: Props) {
  return (
    <Suspense fallback={<CabinetSkeleton />}>
      <Dashboard {...props} />
    </Suspense>
  );
}

async function Dashboard({ params }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await connection();
  const member = await requireMember(locale);

  // Платёжной системе дашборд компании не про что: своих отзывов у неё нет,
  // есть упоминания её карт в отзывах о чужих приложениях.
  const system = cardSystemOf(member.companySlug);
  if (system) return <CardsDashboard member={member} system={system} />;

  const now = new Date();
  // Плашка — по сегменту, где у банка больше данных: его и откроет «Подробнее».
  const segment = await defaultSegment(member.companySlug);
  const [data, plaque] = await Promise.all([
    getCompanyDashboard(member.companyId, member.categoryId, now),
    getMarketPlaque(member.companySlug, segment),
  ]);

  const t = await getTranslations("cabinet.dash");
  const tu = await getTranslations("web.units");
  const format = await getFormatter();
  const ru = locale === "ru";

  const percent = (v: number) => format.number(v, { style: "percent", maximumFractionDigits: 0 });
  const points = (v: number) =>
    `${v > 0 ? "+" : "−"}${format.number(Math.abs(v), { style: "percent", maximumFractionDigits: 0 })}`;
  const relative = (v: number) =>
    `${v > 0 ? "+" : "−"}${format.number(Math.abs(v), { style: "percent", maximumFractionDigits: 0 })}`;

  /** Плитка доли: мало данных — честное «мало данных» вместо 0% и 100%. */
  const shareCard = (label: string, m: Metric, index: number, goodWhen: GoodWhen = "up", accent = false) => (
    <KpiCard
      label={label}
      accent={accent}
      index={index}
      dim={m.value === null}
      value={
        m.value === null ? (
          t("noData")
        ) : (
          <CountUp
            value={m.value}
            text={percent(m.value)}
            locale={locale}
            options={{ style: "percent", maximumFractionDigits: 0 }}
          />
        )
      }
      hint={m.value === null ? t("noDataHint", { n: m.cases }) : undefined}
      badge={
        m.value === null ? null : (
          <TrendBadge trend={m.trend} goodWhen={goodWhen} onBrand={accent} text={m.trend ? points(m.trend.delta) : ""} />
        )
      }
    />
  );

  const topics: TopicBarView[] = data.topics.map((tp) => ({
    key: tp.slug ?? "none",
    name: (ru ? tp.nameRu : tp.nameUz) || t("noTopic"),
    count: tp.count,
    trend: tp.trend,
    trendText: tp.trend ? relative(tp.trend.delta) : null,
  }));

  const written = format.dateTime(now, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const date = written.charAt(0).toUpperCase() + written.slice(1);

  return (
    <CabinetShell member={member} active="dashboard" title={t("title")} subtitle={date}>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <KpiCard
          accent
          label={t("open")}
          index={0}
          value={<CountUp value={data.open.total} text={format.number(data.open.total)} locale={locale} />}
          hint={t("openOld", { days: OLD_CASE_DAYS, n: data.open.old })}
          badge={
            data.open.newThisWeek > 0 ? (
              <span className="rounded-full bg-white/15 px-2 py-1 text-xs font-bold tabular-nums text-white">
                +{data.open.newThisWeek}
              </span>
            ) : null
          }
        />
        <KpiCard
          label={t("firstResponse")}
          index={1}
          dim={data.firstResponse.value === null}
          value={
            data.firstResponse.value === null
              ? t("noData")
              : formatDurationWith(tu, data.firstResponse.value * HOUR_MS)
          }
          hint={data.firstResponse.value === null ? t("noDataHint", { n: data.firstResponse.cases }) : t("firstResponseHint")}
          badge={
            <TrendBadge
              trend={data.firstResponse.trend}
              goodWhen="down"
              text={data.firstResponse.trend ? relative(data.firstResponse.trend.delta) : ""}
            />
          }
        />
        {shareCard(t("answeredShare"), data.answeredShare, 2)}
        {shareCard(t("resolvedShare"), data.resolvedShare, 3)}
        {shareCard(t("repeatShare"), data.repeatShare, 4, "down")}
      </div>

      {plaque ? (
        <section className="rz flex flex-wrap items-center gap-x-5 gap-y-3 rounded-3xl bg-surface p-5 shadow-card">
          <p className="min-w-0 flex-1 text-sm font-semibold leading-snug">
            {t(`market.plaque.${plaque.segment}`, {
              place: plaque.ratingPlace,
              banks: plaque.banks,
              own: percent(plaque.negative),
              market: percent(plaque.marketNegative),
            })}
          </p>
          <Link
            href={`/cabinet/market?seg=${plaque.segment}&period=${plaque.period}`}
            className="pr shrink-0 rounded-2xl bg-brand-soft px-4 py-2 text-sm font-bold text-brand"
          >
            {t("market.more")}
          </Link>
        </section>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr_1fr]">
        <section className="rz flex flex-col rounded-3xl bg-surface p-5 shadow-card">
          <h2 className="text-lg font-extrabold tracking-[-0.02em]">{t("topTopics")}</h2>
          <TopicBars topics={topics} empty={t("topicsEmpty")} />
        </section>

        <section className="rz st flex flex-col items-center gap-3 rounded-3xl bg-surface p-5 text-center shadow-card" style={{ "--i": 1 } as CSSProperties}>
          <h2 className="self-start text-lg font-extrabold tracking-[-0.02em]">{t("rank")}</h2>
          {data.rank ? (
            <>
              <RankDonut
                place={data.rank.place}
                total={data.rank.total}
                label={t("rankOfShort", { total: data.rank.total })}
                locale={locale}
              />
              <p className="text-sm font-semibold text-ink-soft">
                {t("rankOf", { total: data.rank.total })}
              </p>
              <p className="text-sm font-bold">
                {data.rank.shift === null || data.rank.shift === 0
                  ? t("rankSame")
                  : t("rankShift", { n: Math.abs(data.rank.shift), dir: data.rank.shift > 0 ? "↑" : "↓" })}
              </p>
              <HowCounted label={t("howCounted")} text={t("rankFormula")} />
            </>
          ) : (
            <p className="py-10 text-sm text-ink-faint">{t("rankEmpty")}</p>
          )}
        </section>

        <section className="rz st flex flex-col gap-4 rounded-3xl bg-surface p-5 shadow-card" style={{ "--i": 2 } as CSSProperties}>
          <h2 className="text-lg font-extrabold tracking-[-0.02em]">{t("level")}</h2>
          <div className="flex items-center gap-3">
            <LevelShield step={data.level.step} className="h-11 w-auto shrink-0" />
            <p className="text-[19px] font-extrabold leading-tight tracking-[-0.02em]">
              {t(`levels.${data.level.key}`)}
              <span className="block text-xs font-bold text-ink-faint">
                {t("levelStep", { n: data.level.step })}
              </span>
            </p>
          </div>
          <div className="flex items-center gap-3">
            <ProgressBar value={data.level.progress} />
            <span className="text-sm font-bold tabular-nums">{percent(data.level.progress)}</span>
          </div>
          <div className="mt-auto border-t border-line pt-3">
            {data.next ? (
              <p className="text-sm leading-snug text-ink-soft">
                {t("nextAchievement", { name: t(`achievements.${data.next.key}`), n: data.next.left })}
              </p>
            ) : (
              <p className="text-sm font-semibold text-brand">{t("allAchievements")}</p>
            )}
            <Link href="/cabinet/achievements" className="mt-2 inline-block text-sm font-bold text-brand hover:underline">
              {t("allAchievementsLink")}
            </Link>
          </div>
        </section>
      </div>

      <section className="rv flex flex-col gap-4 rounded-3xl bg-surface p-5 shadow-card">
        <h2 className="text-lg font-extrabold tracking-[-0.02em]">{t("achievementsTitle")}</h2>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {data.achievements.map((a, i) => (
            <li
              key={a.key}
              style={{ "--i": i } as CSSProperties}
              className={`rv st flex items-center gap-3 rounded-2xl p-3.5 ${
                a.earned ? "fl bg-brand-soft text-brand" : "bg-surface-soft text-ink-faint"
              }`}
            >
              <AchievementBadge achievement={a.key} className="size-6 shrink-0" />
              <span className="flex min-w-0 flex-col leading-tight">
                <span className="text-sm font-bold text-foreground">{t(`achievements.${a.key}`)}</span>
                <span className="text-xs">
                  {a.earned ? t("earned") : t(`achievementsLeft.${a.key}`, { n: a.left })}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </CabinetShell>
  );
}
