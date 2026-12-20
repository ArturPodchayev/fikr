import type { CSSProperties } from "react";
import { getFormatter, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { CabinetShell } from "@/components/cabinet/shell";
import { KpiCard } from "@/components/cabinet/dashboard-cards";
import { QuoteList } from "@/components/cabinet/market-blocks";
import type { CabinetMember } from "@/server/cabinet/auth";
import { getCardsView, getFikrCardReviews } from "@/server/cabinet/cards";
import type { CardSystem } from "@/server/cabinet/market-metrics";

/**
 * Главный экран кабинета платёжной системы. Своих отзывов у Humo и Visa почти
 * нет: их карты упоминают в отзывах о чужих приложениях — это и показываем,
 * а блок «отзывы о вашем приложении» честно пишет «мало данных», пока их нет.
 */
export async function CardsDashboard({
  member,
  system,
}: {
  member: CabinetMember;
  system: CardSystem;
}) {
  const [view, fikr] = await Promise.all([getCardsView(system, member.companySlug), getFikrCardReviews(system)]);

  const t = await getTranslations("cabinet.cards");
  const tm = await getTranslations("cabinet.market");
  const tsys = await getTranslations("cabinet.market.cardSystem");
  const tth = await getTranslations("cabinet.market.cardTheme");
  const tst = await getTranslations("cabinet.status");
  const format = await getFormatter();
  const name = tsys(system);
  const percent = (v: number) => format.number(v, { style: "percent", maximumFractionDigits: 0 });
  const day = (date: string) =>
    format.dateTime(new Date(`${date}T00:00:00Z`), { day: "numeric", month: "short", timeZone: "UTC" });
  const fullDay = (date: string) => date.split("-").reverse().join(".");
  const span = view.dateFrom && view.dateTo ? `${fullDay(view.dateFrom)} — ${fullDay(view.dateTo)}` : "—";

  const ownBlock = (
    <section className="rv flex flex-col gap-2 rounded-[12px] border border-line bg-surface p-5">
      <h2 className="text-lg font-semibold tracking-[-0.02em]">{t("ownTitle")}</h2>
      {view.ownReviews ? (
        <>
          <p className="text-sm leading-relaxed text-ink-soft">{t("ownFound", { n: view.ownReviews })}</p>
          <Link href="/cabinet/market" className="text-sm font-semibold text-accent hover:underline">
            {t("toMarket")}
          </Link>
        </>
      ) : (
        <p className="text-sm leading-relaxed text-ink-soft">{t("ownEmpty")}</p>
      )}
    </section>
  );

  const maxIssuer = Math.max(...fikr.issuers.map((r) => r.reviews), 1);
  const fikrBlock = (
    <section className="rz flex flex-col gap-4 rounded-[12px] border border-line bg-surface p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-[-0.02em]">{t("fikrTitle", { system: name })}</h2>
        <p className="text-xs text-ink-faint">{t("fikrHint")}</p>
      </div>
      {fikr.total ? (
        <>
          <p className="text-sm text-ink-soft">
            {t("fikrTotals", { n: fikr.total, open: fikr.open, banks: fikr.issuers.length })}
          </p>
          <div className="grid gap-5 lg:grid-cols-2">
            <ul className="flex flex-col gap-2.5">
              {fikr.issuers.map((row, i) => (
                <li key={row.slug} style={{ "--i": Math.min(i, 8) } as CSSProperties} className="rv flex flex-col gap-1">
                  <span className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate font-semibold">{row.name}</span>
                    <span className="shrink-0 tabular-nums text-ink-soft">
                      {row.reviews}
                      {row.open ? <span className="text-danger"> · {t("fikrOpen", { n: row.open })}</span> : null}
                    </span>
                  </span>
                  <span
                    aria-hidden
                    className="h-2 rounded-full bg-accent"
                    style={{ width: `${Math.max(6, Math.round((row.reviews / maxIssuer) * 100))}%` }}
                  />
                </li>
              ))}
            </ul>
            <ul className="flex flex-col divide-y divide-line">
              {fikr.latest.map((r) => (
                <li key={r.number} className="py-2.5 first:pt-0">
                  <Link href={`/c/${r.number}`} className="flex flex-col gap-1 hover:opacity-80">
                    <span className="flex flex-wrap items-baseline gap-x-2 text-xs text-ink-faint">
                      <span className="font-semibold text-ink">{t("fikrCard", { system: name, bank: r.issuerName })}</span>
                      <span>№{r.number}</span>
                      <span>{day(r.createdAt.slice(0, 10))}</span>
                      <span className={r.answered ? "text-ok" : "text-danger"}>
                        {tst(r.status as Parameters<typeof tst>[0])}
                      </span>
                    </span>
                    <span className="line-clamp-2 text-sm leading-relaxed">{r.title ?? r.excerpt}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </>
      ) : (
        <p className="text-sm leading-relaxed text-ink-soft">{t("fikrEmpty", { system: name })}</p>
      )}
    </section>
  );

  if (!view.mentions) {
    return (
      <CabinetShell member={member} active="dashboard" title={t("title")} subtitle={t("subtitle", { system: name })}>
        <section className="rz flex flex-col gap-2 rounded-[12px] border border-line bg-surface p-6">
          <h2 className="text-lg font-semibold tracking-[-0.02em]">{t("few")}</h2>
          <p className="text-sm leading-relaxed text-ink-soft">{t("fewHint", { system: name })}</p>
        </section>
        {fikrBlock}
        {ownBlock}
      </CabinetShell>
    );
  }

  const maxApp = Math.max(...view.apps.map((a) => a.mentions), 1);
  const maxTheme = Math.max(...view.themes.map((th) => th.negatives), 1);

  return (
    <CabinetShell member={member} active="dashboard" title={t("title")} subtitle={t("subtitle", { system: name })}>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard accent label={t("mentions")} index={0} value={format.number(view.mentions)} hint={span} />
        <KpiCard
          label={t("negative")}
          index={1}
          value={format.number(view.negatives)}
          hint={percent(view.negatives / view.mentions)}
        />
        <KpiCard
          label={t("negativeShare")}
          index={2}
          value={percent(view.negatives / view.mentions)}
          hint={t("appsHint")}
        />
        <KpiCard
          label={t("answered")}
          index={3}
          value={format.number(view.answered)}
          hint={t("answeredHint")}
        />
      </div>

      {fikrBlock}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rz flex flex-col gap-3 rounded-[12px] border border-line bg-surface p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold tracking-[-0.02em]">{t("apps")}</h2>
            <p className="text-xs text-ink-faint">{t("appsHint")}</p>
          </div>
          {view.apps.length ? (
            <ul className="flex flex-col gap-2.5">
              {view.apps.map((app, i) => (
                <li key={app.appName} style={{ "--i": Math.min(i, 8) } as CSSProperties} className="rv flex flex-col gap-1">
                  <span className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate font-semibold">{app.appName}</span>
                    <span className="shrink-0 tabular-nums text-ink-soft">
                      {app.mentions} · <span className="text-danger">{app.negatives}</span>
                    </span>
                  </span>
                  <span aria-hidden className="flex h-2 overflow-hidden rounded-full bg-surface-soft">
                    <span
                      className="bg-danger"
                      style={{ width: `${Math.round((app.negatives / maxApp) * 100)}%` }}
                    />
                    <span
                      className="bg-line-strong"
                      style={{ width: `${Math.round(((app.mentions - app.negatives) / maxApp) * 100)}%` }}
                    />
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-sm text-ink-faint">{t("appsEmpty")}</p>
          )}
        </section>

        <section className="rz flex flex-col gap-3 rounded-[12px] border border-line bg-surface p-5" style={{ "--i": 1 } as CSSProperties}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold tracking-[-0.02em]">{t("themes")}</h2>
            <p className="text-xs text-ink-faint">{t("themesHint")}</p>
          </div>
          <ul className="flex flex-col gap-2.5">
            {view.themes.map((row, i) => (
              <li key={row.theme} style={{ "--i": Math.min(i, 8) } as CSSProperties} className="rv flex flex-col gap-1">
                <span className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate font-semibold">{tth(row.theme)}</span>
                  <span className="shrink-0 tabular-nums text-ink-soft">{row.negatives}</span>
                </span>
                <span
                  aria-hidden
                  className="h-2 rounded-full bg-line-strong"
                  style={{ width: `${Math.max(6, Math.round((row.negatives / maxTheme) * 100))}%` }}
                />
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="rv flex flex-col gap-3 rounded-[12px] border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold tracking-[-0.02em]">{t("quotes")}</h2>
        <QuoteList
          quotes={view.quotes}
          empty={tm("quotesEmpty")}
          openLabel={tm("openInStore")}
          dateOf={day}
        />
      </section>

      {ownBlock}

      <section className="rv flex flex-col gap-2 rounded-[12px] bg-surface-soft p-5">
        <p className="text-xs leading-relaxed text-ink-soft">{t("source", { n: view.mentions, period: span })}</p>
      </section>
    </CabinetShell>
  );
}
