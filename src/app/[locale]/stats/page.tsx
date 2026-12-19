import { Suspense } from "react";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BlockSkeleton, SiteShell } from "@/components/site/site-shell";
import { getPlatformStats } from "@/server/public/platform";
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
    [t("myidVerified"), String(s.myidVerified)],
    [t("ableVerified"), String(s.ableVerified)],
    [t("complaints"), String(s.complaints)],
    [t("answered"), `${s.answered} (${share(s.answered, s.complaints)}%)`],
    [t("resolved"), `${s.resolved} (${share(s.resolved, s.complaints)}%)`],
  ];

  return (
    <SiteShell>
      <section className="mx-auto flex w-full max-w-2xl flex-col gap-4">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("title")}</h1>
        <p className="text-pretty text-ink-soft">{t("lead")}</p>
        <dl className="divide-y divide-stone-100 rounded-2xl border border-line bg-surface shadow-card">
          {rows.map(([label, value]) => (
            <div key={label} className="flex items-baseline justify-between gap-4 px-5 py-4">
              <dt className="text-ink-soft">{label}</dt>
              <dd className="text-xl font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </SiteShell>
  );
}
