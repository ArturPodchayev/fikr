import { Suspense } from "react";
import { connection } from "next/server";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { KpiCard, RankDonut, TrendBadge } from "@/components/cabinet/dashboard-cards";
import { CountUp } from "@/components/motion";
import { CabinetShell, CabinetSkeleton } from "@/components/cabinet/shell";
import { formatDurationWith, HOUR_MS } from "@/lib/duration";
import { getCompanyDashboard, WINDOW_DAYS } from "@/server/cabinet/dashboard";
import { audienceFromQuery } from "@/server/ai/audience";
import { requireMember, toLocale } from "../guard";

type Props = PageProps<"/[locale]/cabinet/rating">;

export default function RatingPage(props: Props) {
  return (
    <Suspense fallback={<CabinetSkeleton />}>
      <Rating {...props} />
    </Suspense>
  );
}

/** Место в отрасли и три множителя индекса — чтобы было видно, что тянет вниз. */
async function Rating({ params, searchParams }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await connection();
  const member = await requireMember(locale);
  const audience = audienceFromQuery((await searchParams).aud, member.defaultAudience);
  const data = await getCompanyDashboard(member.companyId, member.categoryId, new Date(), audience);

  const t = await getTranslations("cabinet.dash");
  const tu = await getTranslations("web.units");
  const format = await getFormatter();
  const percent = (v: number) => format.number(v, { style: "percent", maximumFractionDigits: 0 });
  // Если хотя бы один множитель «мало данных» — индекс не число, а обещание.
  const thin = [data.answeredShare, data.resolvedShare, data.firstResponse].find((m) => m.value === null);
  const points = (v: number) =>
    `${v > 0 ? "+" : "−"}${format.number(Math.abs(v), { style: "percent", maximumFractionDigits: 0 })}`;

  return (
    <CabinetShell
      member={member}
      active="rating"
      audience={audience}
      title={t("rankTitle")}
      subtitle={t("windowHint", { days: WINDOW_DAYS })}
    >
      <div className="grid gap-4 lg:grid-cols-[1fr_1.6fr]">
        <section className="rv flex flex-col items-center gap-3 rounded-[12px] border border-line bg-surface p-6 text-center">
          {data.rank ? (
            <>
              <RankDonut
                place={data.rank.place}
                total={data.rank.total}
                label={t("rankOfShort", { total: data.rank.total })}
                locale={locale}
              />
              <p className="text-sm font-semibold text-ink-soft">{t("rankOf", { total: data.rank.total })}</p>
              {thin ? (
                <p className="text-base font-bold leading-snug text-ink-soft">{t("indexThin")}</p>
              ) : (
                <p className="text-3xl font-semibold tabular-nums tracking-[-0.03em]">
                  <CountUp
                    value={data.rank.index}
                    text={format.number(data.rank.index, { maximumFractionDigits: 1 })}
                    locale={locale}
                    options={{ maximumFractionDigits: 1 }}
                  />
                </p>
              )}
              <p className="text-sm text-ink-soft">{thin ? t("lowData", { n: thin.cases }) : t("indexLabel")}</p>
              <p className="text-sm font-bold">
                {data.rank.shift === null || data.rank.shift === 0
                  ? t("rankSame")
                  : t("rankShift", { n: Math.abs(data.rank.shift), dir: data.rank.shift > 0 ? "↑" : "↓" })}
              </p>
            </>
          ) : (
            <p className="py-16 text-sm text-ink-faint">{t("rankEmpty")}</p>
          )}
        </section>

        <div className="grid gap-4 sm:grid-cols-3">
          <KpiCard
            label={t("answeredShare")}
            index={0}
            dim={data.answeredShare.value === null}
            value={data.answeredShare.value === null ? t("noData") : percent(data.answeredShare.value)}
            badge={
              <TrendBadge
                trend={data.answeredShare.trend}
                text={data.answeredShare.trend ? points(data.answeredShare.trend.delta) : ""}
              />
            }
          />
          <KpiCard
            label={t("resolvedShare")}
            index={1}
            dim={data.resolvedShare.value === null}
            value={data.resolvedShare.value === null ? t("noData") : percent(data.resolvedShare.value)}
            badge={
              <TrendBadge
                trend={data.resolvedShare.trend}
                text={data.resolvedShare.trend ? points(data.resolvedShare.trend.delta) : ""}
              />
            }
          />
          <KpiCard
            label={t("firstResponse")}
            index={2}
            dim={data.firstResponse.value === null}
            value={
              data.firstResponse.value === null
                ? t("noData")
                : formatDurationWith(tu, data.firstResponse.value * HOUR_MS)
            }
          />
          <p className="rounded-[12px] bg-surface-soft p-5 text-sm leading-relaxed text-ink-soft sm:col-span-3">
            {t("rankFormula")}
          </p>
        </div>
      </div>
    </CabinetShell>
  );
}
