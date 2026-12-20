import type { CSSProperties, ReactNode } from "react";
import { getFormatter, getTranslations } from "next-intl/server";
import { TopicsChart } from "@/app/[locale]/media/topics-chart";
import { BrandLogo } from "@/components/brand-logo";
import { CabinetShell } from "@/components/cabinet/shell";
import { RevealWatcher } from "@/components/motion";
import { CopyFact } from "@/components/cabinet/copy-fact";
import { KpiCard } from "@/components/cabinet/dashboard-cards";
import { AlertList, QuoteList } from "@/components/cabinet/market-blocks";
import { HeatGrid, WeeklyBars } from "@/components/cabinet/overview-blocks";
import { Card, SectionTitle } from "@/components/cabinet/ui";
import { Link } from "@/i18n/navigation";
import { formatDurationWith } from "@/lib/duration";
import type { CabinetMember } from "@/server/cabinet/auth";
import {
  DEFAULT_PERIOD,
  isCategory,
  negativeShare,
  SEGMENT_PERIODS,
  SEGMENTS,
  type MarketAlert,
  type MarketCategory,
  type Period,
  type Segment,
} from "@/server/cabinet/market-metrics";
import { getMediaView, WEEK_DAYS } from "@/server/media/market";
import { getNewsroomQuotes, getPeopleCount, getSegmentSummaries, getSegmentTrend } from "@/server/media/newsroom";
import { silentNow } from "@/server/media/newsroom-metrics";
import { getPulse } from "@/server/public/pulse";
import { requestNow } from "@/server/public/time";

/**
 * Главный экран кабинета редакции (kun.uz). Своих отзывов у медиа нет, поэтому
 * вместо «вас» — весь рынок: рейтинг сегмента, кто молчит прямо сейчас на
 * fikrhaq, темы недели, всплески негатива, тренд сегмента против рынка,
 * сравнение сегментов и цитаты с источником. Каждую цифру можно скопировать
 * готовой фразой с подписью, график темы — скачать PNG, срез — CSV.
 *
 * Только боевые данные: отзывы из сторов (market_reviews) и живые отзывы
 * fikrhaq без демо и без переносов из открытых источников.
 */

/** Сколько строк рейтинга показываем: дальше — в полном срезе и CSV. */
const RATING_ROWS = 12;
/** Сколько тем в теплокарте. */
const HEAT_ROWS_SHOWN = 6;
/** Сколько свежих отзывов fikrhaq показываем. */
const LIVE_EVENTS = 3;

function pick<T extends string>(value: string | string[] | undefined, allowed: readonly T[]): T | null {
  const first = Array.isArray(value) ? value[0] : value;
  return first && (allowed as readonly string[]).includes(first) ? (first as T) : null;
}

export interface NewsroomQuery {
  seg?: string | string[];
  period?: string | string[];
  cell?: string | string[];
}

export async function NewsroomDashboard({
  member,
  query,
  locale,
}: {
  /** null — публичная страница /market: без кабинета и без входа. */
  member: CabinetMember | null;
  query: NewsroomQuery;
  locale: string;
}) {
  const segment: Segment = pick(query.seg, SEGMENTS) ?? "retail";
  const periods = SEGMENT_PERIODS[segment];
  const period: Period = pick(query.period, periods) ?? DEFAULT_PERIOD[segment];

  const [view, summaries, trend, pulse, nowMs, people] = await Promise.all([
    getMediaView(segment, period),
    getSegmentSummaries(),
    getSegmentTrend(segment),
    getPulse(),
    requestNow(),
    member ? Promise.resolve(0) : getPeopleCount(),
  ]);

  // Ячейка теплокарты: «банк|тема». Чужой банк или выдуманная тема — без выбора.
  const rawCell = (Array.isArray(query.cell) ? query.cell[0] : query.cell) ?? "";
  const [cellBank, cellCategory] = rawCell.split("|");
  const cell =
    cellBank && cellCategory && isCategory(cellCategory) && view.heatBanks.includes(cellBank)
      ? { bankName: cellBank, category: cellCategory as MarketCategory }
      : null;
  const quotes = await getNewsroomQuotes(segment, period, cell);

  const t = await getTranslations("newsroom");
  const tm = await getTranslations("cabinet.market");
  const tc = await getTranslations("cabinet.market.cat");
  const tu = await getTranslations("web.units");
  const format = await getFormatter();

  const num = (v: number) => format.number(v);
  const percent = (v: number) => format.number(v, { style: "percent", maximumFractionDigits: 0 });
  const rating = (v: number) => format.number(v, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const day = (date: string) =>
    format.dateTime(new Date(`${date}T00:00:00Z`), { day: "numeric", month: "short", timeZone: "UTC" });
  const fullDay = (date: string) => date.split("-").reverse().join(".");
  const span =
    view.dateFrom && view.dateTo ? `${fullDay(view.dateFrom)} — ${fullDay(view.dateTo)}` : tm(`periodRange.${period}`);
  const segName = tm(`segments.${segment}`);

  const href = (next: { seg?: Segment; period?: Period }) => {
    const seg = next.seg ?? segment;
    const p = next.seg ? DEFAULT_PERIOD[next.seg] : (next.period ?? period);
    return `${member ? "/cabinet" : "/market"}?seg=${seg}&period=${p}`;
  };

  const chip = (key: string, label: string, to: string, active: boolean) => (
    <Link
      key={key}
      href={to}
      aria-current={active ? "page" : undefined}
      className={`pr inline-flex h-9 items-center rounded-full border px-3.5 text-[13px] font-semibold transition-colors ${
        active
          ? "border-transparent bg-foreground text-background"
          : "border-line bg-surface text-ink-soft hover:text-foreground"
      }`}
    >
      {label}
    </Link>
  );

  const chips = (
    <div className="rz flex flex-wrap items-center gap-2">
      {SEGMENTS.map((s) => chip(s, tm(`segments.${s}`), href({ seg: s }), s === segment))}
      {periods.length > 1 ? <span aria-hidden className="mx-1 h-5 w-px bg-line" /> : null}
      {periods.length > 1
        ? periods.map((p) => chip(p, tm(`periods.${p}`), href({ period: p }), p === period))
        : null}
      <span className="ml-auto text-xs text-ink-faint">{t("sourceLine", { period: span })}</span>
    </div>
  );

  const subtitle = t("subtitle", { analyzed: num(pulse.analyzed) });
  const shell = (children: ReactNode) =>
    member ? (
      <CabinetShell member={member} active="dashboard" title={t("title")} subtitle={subtitle}>
        {children}
      </CabinetShell>
    ) : (
      <div className="cab flex min-h-dvh flex-1 flex-col bg-background text-foreground">
        <div className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col gap-4 p-3 lg:gap-5 lg:p-6">
          <header className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link href="/" aria-label="fikrhaq" className="text-2xl leading-none">
              <BrandLogo />
            </Link>
            <span aria-hidden className="hidden h-6 w-px bg-line-strong sm:block" />
            <div className="min-w-0 flex-1">
              <h1 className="h-page">{t("title")}</h1>
              <p className="mt-0.5 text-sm text-ink-soft">{subtitle}</p>
            </div>
            <span className="flex flex-wrap items-center gap-2 text-sm">
              <span className="rounded-full border border-line bg-surface px-3 py-1.5 font-semibold tabular-nums">
                {t("public.people", { n: num(people) })}
              </span>
              <span className="rounded-full border border-line bg-surface px-3 py-1.5 font-semibold tabular-nums">
                {t("public.reviews", { n: num(pulse.analyzed) })}
              </span>
              <Link
                href="/pulse"
                className="pr inline-flex items-center gap-1.5 rounded-full bg-foreground px-3 py-1.5 font-semibold text-background"
              >
                <span aria-hidden className="size-2 rounded-full bg-danger" />
                {t("public.pulse")}
              </Link>
            </span>
          </header>
          <main className="page flex flex-1 flex-col gap-4 lg:gap-5">{children}</main>
        </div>
        <RevealWatcher />
      </div>
    );

  const panelHead = (title: ReactNode, aside?: ReactNode) => (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      {title}
      {aside ? <span className="text-sm text-ink-faint">{aside}</span> : null}
    </div>
  );

  // --- Живые отзывы fikrhaq: кто молчит прямо сейчас ------------------------
  const silent = silentNow(pulse.banks);
  const waited = (iso: string) => formatDurationWith(tu, nowMs - Date.parse(iso));
  const events = pulse.events.filter((e) => e.kind === "case").slice(0, LIVE_EVENTS);

  const liveCard = (
    <Card className="flex flex-col gap-4" reveal="rv" index={1}>
      {panelHead(<SectionTitle hint={t("live.hint")}>{t("live.title")}</SectionTitle>, t("live.aside"))}
      <dl className="grid grid-cols-3 gap-2 rounded-[10px] bg-surface-soft px-3 py-2.5">
        {(
          [
            ["ours", pulse.ours, ""],
            ["waiting", pulse.waiting, pulse.waiting ? "text-danger" : ""],
            ["answered", pulse.answered, pulse.answered ? "text-ok" : ""],
          ] as const
        ).map(([key, n, tone]) => (
          <div key={key} className="flex flex-col">
            <dd className={`text-xl font-semibold tabular-nums ${tone}`}>{num(n)}</dd>
            <dt className="text-[11px] font-semibold leading-tight text-ink-soft">{t(`live.${key}`)}</dt>
          </div>
        ))}
      </dl>
      {silent.length ? (
        <ul className="flex flex-col divide-y divide-line">
          {silent.map((bank, i) => (
            <li key={bank.slug} style={{ "--i": i } as CSSProperties} className="rv">
              <Link
                href={`/company/${bank.slug}`}
                className="-mx-2 flex items-center gap-3 rounded-[10px] px-2 py-2.5 transition-colors hover:bg-surface-soft"
              >
                <span aria-hidden className="size-2 shrink-0 rounded-full bg-danger" />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{bank.name}</span>
                <span className="shrink-0 text-xs text-ink-soft tabular-nums">{t("live.open", { n: bank.open })}</span>
                <span className="w-24 shrink-0 text-right text-xs font-semibold text-danger tabular-nums">
                  {waited(bank.oldestOpenAt!)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-soft">{t("live.allAnswered")}</p>
      )}
      {events.length ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-[12px] font-semibold uppercase tracking-wide text-ink-faint">{t("live.latest")}</h3>
          <ul className="flex flex-col gap-2">
            {events.map((e) => (
              <li key={e.number}>
                <Link href={`/c/${e.number}`} className="flex flex-col gap-0.5 hover:opacity-80">
                  <span className="flex flex-wrap items-baseline gap-x-2 text-xs text-ink-faint">
                    <span className="font-semibold text-ink">{e.companyName}</span>
                    <span>№{e.number}</span>
                    <span className={e.firstResponseAt ? "text-ok" : "text-danger"}>
                      {e.firstResponseAt ? t("live.replied") : t("live.noReply", { time: waited(e.createdAt) })}
                    </span>
                  </span>
                  <span className="line-clamp-2 text-sm leading-relaxed">{e.text}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <Link href="/pulse" className="mt-auto text-sm font-semibold text-accent hover:underline">
        {t("live.pulse")}
      </Link>
    </Card>
  );

  if (!view.banks.length) {
    return shell(
      <>
        {chips}
        <Card className="flex flex-col gap-2">
          <SectionTitle>{tm("noData")}</SectionTitle>
          <p className="text-sm leading-relaxed text-ink-soft">{t("noData", { segment: segName, min: view.min })}</p>
        </Card>
        {liveCard}
      </>,
    );
  }

  // --- Факты для материала ----------------------------------------------------
  const source = t("facts.source", { period: span });
  const facts: { key: string; text: string }[] = [];
  const topTopic = view.topics[0];
  if (topTopic) {
    const delta = topTopic.count - topTopic.prev;
    facts.push({
      key: "topic",
      text: t("facts.topic", {
        segment: segName,
        topic: tc(topTopic.category),
        n: topTopic.count,
        delta: delta > 0 ? `+${delta}` : delta < 0 ? String(delta) : "±0",
      }),
    });
  }
  const rated = view.banks.filter((b) => b.avgRating !== null);
  if (rated.length >= 2) {
    const best = rated[0]!;
    const worst = rated[rated.length - 1]!;
    facts.push({
      key: "rating",
      text: t("facts.rating", {
        segment: segName,
        best: best.bankName,
        bestRating: rating(best.avgRating!),
        worst: worst.bankName,
        worstRating: rating(worst.avgRating!),
      }),
    });
  }
  const withShare = view.answers.filter((r) => r.share !== null);
  if (withShare.length >= 2) {
    const best = withShare[0]!;
    const worst = withShare[withShare.length - 1]!;
    facts.push({
      key: "answers",
      text: t("facts.answers", {
        best: best.bankName,
        bestShare: percent(best.share!),
        worst: worst.bankName,
        worstShare: percent(worst.share!),
      }),
    });
  }
  const spike = view.alerts.find((a) => a.kind === "negative_spike");
  if (spike) {
    facts.push({
      key: "spike",
      text: t("facts.spike", {
        bank: spike.bankName,
        week: day(spike.week),
        value: percent(spike.value),
        usual: percent(spike.usual),
      }),
    });
  }
  const longest = silent[0];
  if (longest) {
    facts.push({
      key: "live",
      text: t("facts.live", { waiting: pulse.waiting, bank: longest.name, time: waited(longest.oldestOpenAt!) }),
    });
  }

  const factsCard = facts.length ? (
    <Card className="flex flex-col gap-3" index={4}>
      {panelHead(<SectionTitle hint={t("facts.hint")}>{t("facts.title")}</SectionTitle>, source)}
      <ul className="flex flex-col divide-y divide-line">
        {facts.map((fact, i) => (
          <li
            key={fact.key}
            style={{ "--i": i } as CSSProperties}
            className="rz flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:gap-4"
          >
            <p className="min-w-0 flex-1 text-[15px] leading-snug">{fact.text}</p>
            <CopyFact
              text={`${fact.text}\n${fact.key === "live" ? t("facts.liveSource") : source}`}
              labels={{ copy: t("copy"), copied: t("copied"), share: t("share") }}
            />
          </li>
        ))}
      </ul>
    </Card>
  ) : null;

  // --- Рейтинг сегмента ---------------------------------------------------------
  const answersOf = new Map(view.answers.map((r) => [r.bankName, r]));
  const ratingRows = view.banks.slice(0, RATING_ROWS);
  const negTop = Math.max(...ratingRows.map(negativeShare), 0.01);
  const ratingCard = (
    <Card className="flex flex-col gap-3" reveal="rv">
      {panelHead(
        <SectionTitle hint={t("rating.hint", { min: view.min })}>{t("rating.title", { segment: segName })}</SectionTitle>,
        t("rating.aside", { n: view.banks.length }),
      )}
      <div className="-mx-1 overflow-x-auto">
        <table className="w-full min-w-[520px] text-sm">
          <thead>
            <tr className="text-left text-[11px] font-semibold uppercase tracking-wide text-ink-faint">
              <th className="px-1 py-2 font-semibold">#</th>
              <th className="px-1 py-2 font-semibold">{t("rating.company")}</th>
              <th className="px-1 py-2 text-right font-semibold">{t("rating.rating")}</th>
              <th className="px-1 py-2 font-semibold">{t("rating.negative")}</th>
              <th className="px-1 py-2 text-right font-semibold">{t("rating.answers")}</th>
              <th className="px-1 py-2 text-right font-semibold">{t("rating.reviews")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {ratingRows.map((bank, i) => {
              const answers = answersOf.get(bank.bankName);
              const neg = negativeShare(bank);
              const worse = view.medianNegative !== null && neg > view.medianNegative;
              return (
                <tr key={bank.bankName} style={{ "--i": Math.min(i, 10) } as CSSProperties} className="rv">
                  <td className="px-1 py-2.5 tabular-nums text-ink-faint">{i + 1}</td>
                  <td className="max-w-[12rem] truncate px-1 py-2.5 font-semibold">
                    {bank.slug ? (
                      <Link href={`/company/${bank.slug}`} className="hover:underline">
                        {bank.bankName}
                      </Link>
                    ) : (
                      bank.bankName
                    )}
                  </td>
                  <td className="px-1 py-2.5 text-right font-semibold tabular-nums">
                    {bank.avgRating === null ? "—" : rating(bank.avgRating)}
                  </td>
                  <td className="w-[30%] px-1 py-2.5">
                    <span className="flex items-center gap-2">
                      <span className="relative h-2 min-w-0 flex-1 rounded-full bg-surface-soft">
                        <span
                          className={`grow absolute inset-y-0 left-0 rounded-full ${worse ? "bg-danger" : "bg-line-strong"}`}
                          style={{ width: `${Math.max(4, Math.round((neg / negTop) * 100))}%` }}
                        />
                      </span>
                      <span className={`w-10 shrink-0 text-right text-xs font-semibold tabular-nums ${worse ? "text-danger" : "text-ink-soft"}`}>
                        {percent(neg)}
                      </span>
                    </span>
                  </td>
                  <td className="px-1 py-2.5 text-right tabular-nums text-ink-soft">
                    {answers?.share === null || answers === undefined ? "—" : percent(answers.share)}
                  </td>
                  <td className="px-1 py-2.5 text-right tabular-nums text-ink-faint">{num(bank.reviews)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {view.banks.length > RATING_ROWS ? (
        <p className="text-xs text-ink-faint">{t("rating.more", { n: view.banks.length - RATING_ROWS })}</p>
      ) : null}
    </Card>
  );

  // --- Тренд сегмента против рынка ---------------------------------------------
  const showTrend = trend.filter((p) => p.own !== null).length > 1;
  const trendCard = showTrend ? (
    <Card className="flex flex-col gap-4" reveal="rv">
      {panelHead(<SectionTitle hint={t("trend.hint")}>{t("trend.title")}</SectionTitle>, t("trend.aside"))}
      <WeeklyBars
        points={trend}
        labelOf={day}
        ownLabel={segName}
        marketLabel={t("trend.market")}
        bucketLabel={t("trend.bucket")}
        titleOf={(p) =>
          t("trend.point", {
            from: day(p.from),
            to: day(p.to),
            own: p.own === null ? "—" : percent(p.own),
            market: p.market === null ? "—" : percent(p.market),
          })
        }
      />
    </Card>
  ) : null;

  // --- Сравнение сегментов ---------------------------------------------------------
  const segTop = Math.max(...summaries.map((s) => (s.reviews ? s.negatives / s.reviews : 0)), 0.01);
  const segmentsCard = summaries.length > 1 ? (
    <Card className="flex flex-col gap-3" reveal="rv" index={1}>
      {panelHead(<SectionTitle hint={t("segments.hint")}>{t("segments.title")}</SectionTitle>)}
      <ul className="flex flex-col divide-y divide-line">
        {summaries.map((s, i) => {
          const share = s.reviews ? s.negatives / s.reviews : 0;
          const active = s.segment === segment;
          return (
            <li key={s.segment} style={{ "--i": i } as CSSProperties} className="rv">
              <Link
                href={href({ seg: s.segment })}
                className={`-mx-2 flex flex-col gap-1.5 rounded-[10px] px-2 py-3 transition-colors hover:bg-surface-soft ${
                  active ? "bg-surface-soft" : ""
                }`}
              >
                <span className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                  <span className="text-sm font-semibold">{tm(`segments.${s.segment}`)}</span>
                  <span className="text-xs text-ink-faint">
                    {t("segments.meta", { companies: s.companies, reviews: num(s.reviews), period: tm(`periods.${s.period}`) })}
                  </span>
                  <span className="ml-auto text-sm font-semibold tabular-nums">{percent(share)}</span>
                </span>
                <span className="relative h-2 w-full rounded-full bg-surface-soft">
                  <span
                    className="grow absolute inset-y-0 left-0 rounded-full"
                    style={{ width: `${Math.max(4, Math.round((share / segTop) * 100))}%`, background: "var(--grad)" }}
                  />
                </span>
                <span className="flex flex-wrap gap-x-3 text-xs text-ink-soft">
                  {s.avgRating !== null ? <span>{t("segments.rating", { value: rating(s.avgRating) })}</span> : null}
                  {s.answered !== null ? <span>{t("segments.answered", { value: percent(s.answered) })}</span> : null}
                  {s.topCategory ? <span>{t("segments.topic", { topic: tc(s.topCategory) })}</span> : null}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  ) : null;

  // --- Теплокарта и цитаты ---------------------------------------------------------
  const heatRows = view.heat.slice(0, HEAT_ROWS_SHOWN).map((row) => ({
    category: row.category,
    label: tc(row.category),
    cells: row.cells,
  }));
  const showHeat = heatRows.length > 0 && view.heatBanks.length > 1;
  const heatCard = showHeat ? (
    <Card className="flex flex-col gap-4" reveal="rv">
      {panelHead(<SectionTitle hint={t("heat.hint")}>{t("heat.title")}</SectionTitle>, t("heat.aside"))}
      <div className="-mx-1 overflow-x-auto px-1">
        <div className="min-w-[520px]">
          <HeatGrid
            banks={view.heatBanks}
            you={cell?.bankName ?? null}
            youLabel={cell?.bankName ?? ""}
            rows={heatRows}
            titleOf={(bank, label, share, count) =>
              t("heat.cell", { bank, topic: label, share: percent(share), n: count })
            }
            hrefOf={(bank, category) =>
              `${href({})}&cell=${encodeURIComponent(`${bank}|${category}`)}#quotes`
            }
          />
        </div>
      </div>
      <p className="mt-auto text-xs text-ink-faint">{t("heat.legend")}</p>
    </Card>
  ) : null;

  const quotesCard = (
    <section id="quotes" className="rv scroll-mt-4 rounded-[12px] border border-line bg-surface p-5">
      <div className="flex flex-col gap-3">
        {panelHead(
          <SectionTitle hint={t("quotes.hint")}>
            {cell ? t("quotes.cellTitle", { bank: cell.bankName, topic: tc(cell.category) }) : t("quotes.title")}
          </SectionTitle>,
          cell ? (
            <Link href={href({})} className="pr font-semibold text-accent hover:underline">
              {t("quotes.reset")}
            </Link>
          ) : (
            t("quotes.aside")
          ),
        )}
        <QuoteList quotes={quotes} empty={t("quotes.empty")} openLabel={t("quotes.open")} dateOf={day} />
      </div>
    </section>
  );

  // --- Темы недели и всплески ---------------------------------------------------------
  const alertTitle = (alert: MarketAlert) =>
    alert.kind === "negative_spike"
      ? tm("alertSpike", { value: percent(alert.value) })
      : tm("alertWave", { n: alert.value });
  const alertDetail = (alert: MarketAlert) =>
    alert.kind === "negative_spike"
      ? [
          tm("alertUsual", { value: percent(alert.usual) }),
          alert.topCategory ? tc(alert.topCategory) : null,
          alert.version ? tm("alertVersion", { version: alert.version }) : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : tm("alertWaveHint", { n: Math.round(alert.usual) });

  const topicsCard = view.topics.length ? (
    <Card className="flex flex-col gap-4" reveal="rv">
      {panelHead(
        <SectionTitle hint={t("topics.hint", { days: WEEK_DAYS })}>{t("topics.title")}</SectionTitle>,
        view.weekTo ? t("topics.aside", { date: day(view.weekTo) }) : undefined,
      )}
      <TopicsChart
        bars={view.topics.map((topic) => ({ label: tc(topic.category), count: topic.count, prev: topic.prev }))}
        title={t("topics.chartTitle", {
          segment: segName.toLowerCase(),
          date: view.weekTo ? fullDay(view.weekTo) : span,
        })}
        caption={t("topics.chartCaption")}
        source={t("topics.chartSource", { period: span })}
        prevLabel={t("topics.chartPrev")}
        downloadName={`fikrhaq-${segment}-${view.weekTo ?? "week"}.png`}
        downloadLabel={t("downloadPng")}
      />
    </Card>
  ) : null;

  const alertsCard = (
    <Card className="flex flex-col gap-3" reveal="rv" index={1}>
      {panelHead(<SectionTitle hint={tm("block3Hint")}>{t("alerts.title")}</SectionTitle>)}
      <AlertList
        alerts={view.alerts}
        titleOf={alertTitle}
        detailOf={alertDetail}
        dateOf={day}
        empty={t("alerts.empty")}
      />
    </Card>
  );

  const exportCard = (
    <Card className="flex flex-wrap items-center gap-3" reveal="rv">
      <div className="min-w-0 flex-1">
        <SectionTitle>{t("export.title")}</SectionTitle>
        <p className="mt-0.5 text-xs leading-relaxed text-ink-faint">{t("export.hint")}</p>
      </div>
      {member ? (
      <a
        href={`/${locale}/media/export?seg=${segment}&period=${period}`}
        className="pr inline-flex h-11 items-center rounded-[10px] bg-primary px-4 text-sm font-semibold text-primary-ink"
      >
        {t("export.csv")}
      </a>
      ) : null}
      {member ? (
      <Link
        href={`/media?seg=${segment}&period=${period}`}
        className="pr inline-flex h-11 items-center rounded-[10px] border border-line-strong bg-surface px-4 text-sm font-semibold"
      >
        {t("export.full")}
      </Link>
      ) : null}
    </Card>
  );

  const pair = (a: ReactNode, b: ReactNode) =>
    a && b ? <div className="grid items-stretch gap-4 lg:grid-cols-2">{a}{b}</div> : (a ?? b);

  return shell(
    <>
      {chips}
      <div data-tour="kpi" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <KpiCard
          accent
          index={0}
          label={t("kpi.reviews", { segment: segName })}
          value={num(view.totalReviews)}
          hint={t("kpi.reviewsHint", { companies: view.allBanks })}
        />
        <KpiCard
          index={1}
          label={t("kpi.rating")}
          value={view.medianRating === null ? "—" : rating(view.medianRating)}
          hint={t("kpi.ratingHint")}
        />
        <KpiCard
          index={2}
          danger
          label={t("kpi.negative")}
          value={view.medianNegative === null ? "—" : percent(view.medianNegative)}
          hint={t("kpi.negativeHint")}
        />
        <KpiCard
          index={3}
          label={t("kpi.answered")}
          value={view.marketAnswered === null ? "—" : percent(view.marketAnswered)}
          hint={t("kpi.answeredHint")}
        />
      </div>
      {factsCard}
      <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        {ratingCard}
        {liveCard}
      </div>
      {pair(trendCard, segmentsCard)}
      {heatCard}
      {quotesCard}
      {pair(topicsCard, alertsCard)}
      {member ? exportCard : null}
    </>,
  );
}
