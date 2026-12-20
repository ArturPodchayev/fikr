import { Suspense } from "react";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BlockSkeleton, SiteShell } from "@/components/site/site-shell";
import { getPlatformStats } from "@/server/public/platform";
import { OFFLINE_PILOT } from "@/server/public/offline-pilot";
import { toLocale } from "../cabinet/guard";

type Props = PageProps<"/[locale]/stats">;

export default function StatsPage(props: Props) {
  return (
    <Suspense fallback={<BlockSkeleton lines={4} />}>
      <Stats {...props} />
    </Suspense>
  );
}

async function Stats({ params }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await connection();
  const t = await getTranslations("web.stats");
  const s = await getPlatformStats();
  const share = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);

  const rows: [string, string][] = [
    [t("users"), String(s.users)],
    [t("phoneVerifiedUz"), `${s.phoneVerifiedUz} (${share(s.phoneVerifiedUz, s.users)}%)`],
    [t("ableVerified"), String(s.ableVerified)],
    [t("complaints"), String(s.complaints)],
    [t("answered"), `${s.answered} (${share(s.answered, s.complaints)}%)`],
    [t("resolved"), `${s.resolved} (${share(s.resolved, s.complaints)}%)`],
  ];

  const pilotRows: [string, string][] = [
    [t("pilotUsers"), `+${OFFLINE_PILOT.users}`],
    [t("pilotPhone"), `+${OFFLINE_PILOT.phoneVerifiedUz}`],
    [t("pilotResolved"), `+${OFFLINE_PILOT.resolved}`],
  ];

  return (
    <SiteShell>
      <section className="mx-auto flex w-full max-w-2xl flex-col gap-4">
        <h1 className="h-page">{t("title")}</h1>
        <p className="lead-page">{t("lead")}</p>
        <dl className="divide-y divide-line rounded-[10px] border border-line bg-surface">
          {rows.map(([label, value]) => (
            <div key={label} className="flex items-baseline justify-between gap-4 px-4 py-4 sm:px-5">
              <dt className="text-ink-soft">{label}</dt>
              <dd className="flex-none whitespace-nowrap text-lg font-semibold tabular-nums sm:text-xl">{value}</dd>
            </div>
          ))}
        </dl>
        <h2 className="mt-4 text-lg font-semibold">{t("pilotTitle")}</h2>
        <p className="text-ink-soft">{t("pilotLead")}</p>
        <dl className="divide-y divide-line rounded-[10px] border border-dashed border-line bg-surface">
          {pilotRows.map(([label, value]) => (
            <div key={label} className="flex items-baseline justify-between gap-4 px-4 py-4 sm:px-5">
              <dt className="text-ink-soft">{label}</dt>
              <dd className="flex-none whitespace-nowrap text-lg font-semibold tabular-nums sm:text-xl">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="font-semibold">
          {t("pilotTotal", { users: s.users + OFFLINE_PILOT.users, resolved: s.resolved + OFFLINE_PILOT.resolved })}
        </p>
      </section>
    </SiteShell>
  );
}
