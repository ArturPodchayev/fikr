import { Suspense } from "react";
import { connection } from "next/server";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { CabinetShell, CabinetSkeleton } from "@/components/cabinet/shell";
import { getCabinetAnalytics, type Kpis } from "@/server/cabinet/analytics";
import { weekOf } from "@/server/cabinet/weekly";
import { requestNow } from "@/server/public/time";
import { audienceFromQuery } from "@/server/ai/audience";
import { requireMember, toLocale } from "../guard";

type Props = PageProps<"/[locale]/cabinet/analytics">;

export default function AnalyticsPage(props: Props) {
  return (
    <Suspense fallback={<CabinetSkeleton />}>
      <Analytics {...props} />
    </Suspense>
  );
}

const card = "rv flex flex-col gap-4 rounded-[12px] border border-line bg-surface p-5";
/**
 * Недели — серой линейкой (`--line-strong`), и только последняя неделя акцентом:
 * спокойная полоса не красит график в орхидею целиком. Внутри столбика темы
 * различаются ступенями одного тона, «прочее» — самой светлой.
 */
const TOPIC_TONES = [100, 78, 58, 40, 26];
const OTHER_TONE = 12;
const tone = (percent: number, last = false) =>
  `color-mix(in oklab, var(${last ? "--accent" : "--line-strong"}) ${percent}%, var(--surface-soft))`;
const KARMA_REASONS = ["resolved", "resolution_revoked", "rating", "fast_first_response"] as const;

async function Analytics({ params, searchParams }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await connection();
  const member = await requireMember(locale);
  const audience = audienceFromQuery((await searchParams).aud, member.defaultAudience);
  const data = await getCabinetAnalytics(member, new Date(await requestNow()), audience);

  const t = await getTranslations("cabinet");
  const format = await getFormatter();
  const ru = locale === "ru";
  const topicName = (slug: string | null) => {
    const topic = slug ? data.topicNames.get(slug) : undefined;
    return topic ? (ru ? topic.nameRu : topic.nameUz) : t("queue.noTopic");
  };
  const shortDate = (iso: string) => format.dateTime(new Date(`${iso}T00:00:00Z`), { day: "numeric", month: "short", timeZone: "UTC" });
  const pct = (v: number | null) => (v === null ? "—" : format.number(v, { style: "percent", maximumFractionDigits: 0 }));
  const hrs = (v: number | null) => {
    if (v === null) return "—";
    if (v < 1) return t("units.m", { n: Math.max(1, Math.round(v * 60)) });
    if (v < 48) return t("units.h", { n: Math.round(v) });
    return t("units.d", { n: Math.round(v / 24) });
  };

  const { weekly } = data;
  const eventsByWeek = new Map<string, string[]>();
  for (const e of data.events) {
    const w = weekOf(e.date);
    eventsByWeek.set(w, [...(eventsByWeek.get(w) ?? []), `${shortDate(e.date)}: ${e.label}`]);
  }

  const kpiRows: { label: string; pick: (k: Kpis) => string }[] = [
    { label: t("analytics.kpiTotal"), pick: (k) => format.number(k.total) },
    { label: t("analytics.kpiResolved"), pick: (k) => pct(k.resolvedShare) },
    { label: t("analytics.kpiFirstResponse"), pick: (k) => hrs(k.medianFirstResponseHours) },
    { label: t("analytics.kpiResolution"), pick: (k) => hrs(k.medianResolutionHours) },
  ];
  const topMax = Math.max(1, ...data.topTopics.map((r) => r.n));

  return (
    <CabinetShell member={member} active="analytics" title={t("analytics.title")} audience={audience}>
      <section className={card}>
        <h2 className="text-lg font-semibold tracking-[-0.02em]">{t("analytics.weeklyTitle")}</h2>
        {weekly.max === 0 ? (
          <p className="text-sm text-ink-faint">{t("analytics.noData")}</p>
        ) : (
          <>
            <div className="flex h-48 items-end gap-2" role="img" aria-label={t("analytics.weeklyTitle")}>
              {weekly.weeks.map((w, wi) => {
                const total = weekly.counts[wi].reduce((s, n) => s + n, 0);
                const last = wi === weekly.weeks.length - 1;
                return (
                  <div key={w} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                    <span
                      className={`text-xs tabular-nums ${last ? "font-semibold text-foreground" : "font-medium text-ink-soft"}`}
                    >
                      {total || ""}
                    </span>
                    <div
                      className="flex w-full max-w-12 flex-col-reverse overflow-hidden rounded-t-[4px]"
                      style={{ height: `${(total / weekly.max) * 100}%` }}
                      title={weekly.topics
                        .map((tp, ti) => (weekly.counts[wi][ti] ? `${topicName(tp.key)}: ${weekly.counts[wi][ti]}` : ""))
                        .filter(Boolean)
                        .join("\n")}
                    >
                      {weekly.topics.map((tp, ti) =>
                        weekly.counts[wi][ti] ? (
                          <div
                            key={tp.key ?? "other"}
                            style={{
                              flexGrow: weekly.counts[wi][ti],
                              backgroundColor: tone(
                                tp.key === null ? OTHER_TONE : TOPIC_TONES[ti % TOPIC_TONES.length],
                                last,
                              ),
                            }}
                          />
                        ) : null,
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="flex gap-2 border-t border-line pt-1">
              {weekly.weeks.map((w) => (
                <div key={w} className="flex flex-1 flex-col items-center gap-1 text-center">
                  <span className="text-[11px] text-ink-faint">{shortDate(w)}</span>
                  {eventsByWeek.has(w) ? (
                    <span
                      className="size-2.5 rounded-full bg-danger ring-2 ring-danger-soft"
                      title={eventsByWeek.get(w)!.join("\n")}
                    />
                  ) : null}
                </div>
              ))}
            </div>
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-soft">
              {weekly.topics.map((tp, ti) => (
                <li key={tp.key ?? "other"} className="flex items-center gap-1.5">
                  <span
                    className="size-2.5 rounded-sm"
                    style={{
                      backgroundColor: tone(tp.key === null ? OTHER_TONE : TOPIC_TONES[ti % TOPIC_TONES.length]),
                    }}
                  />
                  {topicName(tp.key)} · {tp.total}
                </li>
              ))}
            </ul>
          </>
        )}
        {data.events.length ? (
          <div className="flex flex-col gap-1 text-xs text-ink-soft">
            <span className="font-semibold text-foreground">{t("analytics.events")}</span>
            {data.events.map((e) => (
              <span key={`${e.date}-${e.label}`} className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-danger" />
                {shortDate(e.date)} — {e.label}
              </span>
            ))}
          </div>
        ) : null}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className={card}>
          <h2 className="text-lg font-semibold tracking-[-0.02em]">{t("analytics.marketTitle")}</h2>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-ink-faint">
                <th className="py-1 font-medium">{t("analytics.metric")}</th>
                <th className="py-1 text-right font-medium">{t("analytics.you")}</th>
                <th className="py-1 text-right font-medium">{t("analytics.market")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {kpiRows.map((k) => (
                <tr key={k.label}>
                  <td className="py-2">{k.label}</td>
                  <td className="py-2 text-right font-semibold tabular-nums">{k.pick(data.own)}</td>
                  <td className="py-2 text-right tabular-nums text-ink-soft">{data.market ? k.pick(data.market) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-xs text-ink-faint">{t("analytics.marketHint")}</p>
        </section>

        <section className={card}>
          <h2 className="text-lg font-semibold tracking-[-0.02em]">{t("analytics.topTopicsTitle")}</h2>
          {data.topTopics.length ? (
            <ul className="flex flex-col gap-2">
              {data.topTopics.map((r) => (
                <li key={r.topic ?? "none"} className="flex items-center gap-3 text-sm">
                  <span className="w-40 shrink-0 truncate">{topicName(r.topic)}</span>
                  {topMax >= 3 ? (
                    <span className="h-2.5 flex-1 rounded-full bg-surface-soft">
                      <span
                        className="block h-full rounded-full bg-line-strong"
                        style={{ width: `${(r.n / topMax) * 100}%` }}
                      />
                    </span>
                  ) : (
                    <span className="flex-1" />
                  )}
                  <span className="w-8 text-right font-semibold tabular-nums">{r.n}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-faint">{t("analytics.noData")}</p>
          )}
        </section>
      </div>

      <section className={card}>
        <h2 className="flex items-baseline justify-between text-lg font-semibold tracking-[-0.02em]">
          {t("analytics.karmaTitle")}
          <span className="text-2xl font-semibold tabular-nums">{t("analytics.karmaNow", { n: member.companyKarma })}</span>
        </h2>
        {data.karma.length ? (
          <ul className="divide-y divide-line text-sm">
            {data.karma.map((k, i) => (
              <li key={i} className="flex items-center gap-3 py-1.5">
                <span className={`w-10 text-right font-semibold tabular-nums ${k.delta >= 0 ? "text-ok" : "text-danger"}`}>
                  {k.delta > 0 ? `+${k.delta}` : k.delta}
                </span>
                <span className="flex-1">
                  {(KARMA_REASONS as readonly string[]).includes(k.reason)
                    ? t(`analytics.karmaReason.${k.reason as (typeof KARMA_REASONS)[number]}`)
                    : t("analytics.karmaReason.other")}
                  {k.number ? <span className="text-ink-faint"> · #{k.number}</span> : null}
                </span>
                <span className="text-xs text-ink-faint">
                  {format.dateTime(k.createdAt, { day: "numeric", month: "short" })}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-faint">{t("analytics.noData")}</p>
        )}
      </section>
    </CabinetShell>
  );
}
