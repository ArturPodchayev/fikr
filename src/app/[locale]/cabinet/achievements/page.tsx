import { Suspense, type CSSProperties } from "react";
import { connection } from "next/server";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { AchievementBadge, LevelShield, ProgressBar } from "@/components/cabinet/dashboard-cards";
import { CabinetShell, CabinetSkeleton } from "@/components/cabinet/shell";
import { getCompanyDashboard } from "@/server/cabinet/dashboard";
import { LEVELS } from "@/server/cabinet/metrics";
import { audienceFromQuery } from "@/server/ai/audience";
import { requireMember, toLocale } from "../guard";

type Props = PageProps<"/[locale]/cabinet/achievements">;

export default function AchievementsPage(props: Props) {
  return (
    <Suspense fallback={<CabinetSkeleton />}>
      <Achievements {...props} />
    </Suspense>
  );
}

async function Achievements({ params, searchParams }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await connection();
  const member = await requireMember(locale);
  const audience = audienceFromQuery((await searchParams).aud, member.defaultAudience);
  const data = await getCompanyDashboard(member.companyId, member.categoryId, new Date(), audience);

  const t = await getTranslations("cabinet.dash");
  const format = await getFormatter();
  const earned = data.achievements.filter((a) => a.earned).length;

  return (
    <CabinetShell
      member={member}
      active="achievements"
      audience={audience}
      title={t("achievementsTitle")}
      subtitle={t("achievementsOf", { earned, total: data.achievements.length })}
    >
      <section className="rv flex flex-col gap-4 rounded-[12px] border border-line bg-surface p-5 sm:flex-row sm:items-center sm:gap-6">
        <LevelShield step={data.level.step} className="h-16 w-auto shrink-0" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p className="text-[22px] font-semibold leading-tight tracking-[-0.02em]">
            {t(`levels.${data.level.key}`)}
            <span className="ml-2 text-sm font-bold text-ink-faint">
              {t("levelStep", { n: data.level.step })}
            </span>
          </p>
          <div className="flex items-center gap-3">
            <ProgressBar value={data.level.progress} />
            <span className="text-sm font-bold tabular-nums">
              {format.number(data.level.progress, { style: "percent", maximumFractionDigits: 0 })}
            </span>
          </div>
          <p className="text-sm text-ink-soft">
            {data.level.next && data.level.toNext !== null
              ? t("levelToNext", {
                  name: t(`levels.${data.level.next}`),
                  n: format.number(Math.max(0, data.level.toNext), { maximumFractionDigits: 1 }),
                })
              : t("levelTop")}
          </p>
        </div>
      </section>

      <ul className="grid gap-4 sm:grid-cols-2">
        {data.achievements.map((a, i) => (
          <li
            key={a.key}
            style={{ "--i": i } as CSSProperties}
            className={`rv flex flex-col gap-3 rounded-[12px] p-5 ${
              a.earned ? "border border-line bg-surface" : "lift border border-line bg-surface"
            }`}
          >
            <div className="flex items-center gap-3">
              <span
                className={`grid size-11 shrink-0 place-items-center rounded-[10px] ${
                  a.earned ? "bg-ok-soft text-ok" : "bg-surface-soft text-ink-faint"
                }`}
              >
                <AchievementBadge achievement={a.key} className="size-6" />
              </span>
              <span className="flex min-w-0 flex-col leading-tight">
                <span className="text-base font-semibold">{t(`achievements.${a.key}`)}</span>
                <span className="text-xs text-ink-soft">{t(`achievementsWhat.${a.key}`)}</span>
              </span>
            </div>
            <p className="text-sm font-semibold">
              {a.earned ? (
                <span className="text-ok">{t("earned")}</span>
              ) : (
                <span className="text-ink-soft">{t(`achievementsLeft.${a.key}`, { n: a.left })}</span>
              )}
            </p>
            {a.earned || a.target === 0 ? null : (
              <ProgressBar value={a.target ? a.value / a.target : 0} />
            )}
          </li>
        ))}
      </ul>

      <section className="rv rounded-[12px] bg-surface-soft p-5">
        <h2 className="text-sm font-semibold">{t("levelsTitle")}</h2>
        <ul className="mt-2 flex flex-col gap-1 text-sm text-ink-soft">
          {LEVELS.map((l) => (
            <li key={l.key}>
              <span className="font-bold text-foreground">{t(`levels.${l.key}`)}</span> — {t("levelFrom", { n: l.from })}
            </li>
          ))}
        </ul>
      </section>
    </CabinetShell>
  );
}
