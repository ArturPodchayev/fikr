import { Suspense } from "react";
import { connection } from "next/server";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { RiskBadges, StatusPill } from "@/components/cabinet/badges";
import { LiveTimer } from "@/components/cabinet/live-timer";
import { CabinetShell, CabinetSkeleton } from "@/components/cabinet/shell";
import { Link } from "@/i18n/navigation";
import { formatDurationWith, HOUR_MS } from "@/lib/duration";
import { requestNow } from "@/server/public/time";
import {
  getQueue,
  STATUSES,
  topicsForCompany,
  URGENCIES,
  type QueueFilters,
  type QueueItem,
} from "@/server/cabinet/queue";
import { getCompanyStats } from "@/server/public/stats";
import { hasEnoughCases } from "@/server/ratings/score";
import { requireMember, toLocale } from "./guard";

type Props = PageProps<"/[locale]/cabinet">;

export default function QueuePage(props: Props) {
  return (
    <Suspense fallback={<CabinetSkeleton />}>
      <Queue {...props} />
    </Suspense>
  );
}

function pick<T extends string>(value: string | string[] | undefined, allowed: readonly T[]): T | undefined {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : undefined;
}

const TOP_BLOCK_SIZE = 8;

async function Queue({ params, searchParams }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await connection();
  const member = await requireMember(locale);

  const sp = await searchParams;
  const topics = await topicsForCompany(member.companyId);
  const filters: QueueFilters = {
    status: pick(sp.status, STATUSES),
    urgency: pick(sp.urgency, URGENCIES),
    topic: pick(sp.topic, topics.map((tp) => tp.slug)),
    page: Math.max(1, Number(sp.page) || 1),
  };
  const [queue, stats] = await Promise.all([
    getQueue(member.companyId, filters),
    getCompanyStats(member.companySlug),
  ]);

  const t = await getTranslations("cabinet");
  const tu = await getTranslations("web.units");
  const format = await getFormatter();
  const now = await requestNow();
  const ru = locale === "ru";
  const enough = stats ? hasEnoughCases(stats.complaints) : false;
  const kpis: { label: string; value: string; accent?: boolean }[] = stats
    ? [
        {
          label: t("kpi.answered"),
          value:
            stats.complaints && enough
              ? format.number((stats.complaints - stats.unanswered) / stats.complaints, { style: "percent" })
              : "—",
        },
        {
          label: t("kpi.median"),
          value:
            stats.medianResponseHours === null
              ? "—"
              : formatDurationWith(tu, stats.medianResponseHours * HOUR_MS),
        },
        {
          label: t("kpi.resolved"),
          value:
            stats.complaints && enough
              ? format.number(stats.resolved / stats.complaints, { style: "percent" })
              : "—",
          accent: true,
        },
        { label: t("kpi.karma"), value: format.number(stats.karma) },
      ]
    : [];
  const hrefWith = (page: number) => {
    const q = new URLSearchParams();
    if (filters.status) q.set("status", filters.status);
    if (filters.urgency) q.set("urgency", filters.urgency);
    if (filters.topic) q.set("topic", filters.topic);
    if (page > 1) q.set("page", String(page));
    const s = q.toString();
    return s ? `/cabinet?${s}` : "/cabinet";
  };

  const row = (c: QueueItem) => (
    <li key={c.id}>
      <Link
        href={`/cabinet/c/${c.number}`}
        className="flex flex-col gap-1.5 px-4 py-3 transition-colors hover:bg-surface-soft sm:flex-row sm:items-start sm:gap-4"
      >
        <span className="w-14 shrink-0 pt-0.5 text-sm tabular-nums text-ink-faint">#{c.number}</span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold text-stone-900">
              {(ru ? c.topicRu : c.topicUz) ?? t("queue.noTopic")}
            </span>
            <StatusPill status={c.status} />
            <RiskBadges complaint={c} />
          </span>
          <span className="line-clamp-2 text-sm text-ink-soft">{c.title ? `${c.title}. ${c.excerpt}` : c.excerpt}</span>
        </span>
        <span className="shrink-0">
          <LiveTimer
            createdAt={c.createdAt.toISOString()}
            firstResponseAt={c.firstResponseAt?.toISOString() ?? null}
            now={now}
          />
        </span>
      </Link>
    </li>
  );

  // Спокойно, пока пусто: заголовок нейтральный, цвет несёт только счётчик при n > 0.
  const block = (title: string, items: QueueItem[], empty: string, accent: string) => (
    <section className="flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
      <h2 className="flex items-center justify-between border-b border-line px-4 py-2.5 text-sm font-semibold">
        {title}
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${
            items.length ? accent : "bg-surface-soft text-ink-faint"
          }`}
        >
          {t("queue.count", { count: items.length })}
        </span>
      </h2>
      {items.length ? (
        <ul className="divide-y divide-stone-100">{items.slice(0, TOP_BLOCK_SIZE).map(row)}</ul>
      ) : (
        <p className="px-4 py-6 text-sm text-stone-500">{empty}</p>
      )}
    </section>
  );

  const select = (name: string, label: string, value: string | undefined, options: { value: string; label: string }[]) => (
    <label className="flex flex-col gap-1 text-xs font-medium text-stone-600">
      {label}
      <select
        name={name}
        defaultValue={value ?? ""}
        className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm text-stone-900 transition-colors hover:border-stone-400"
      >
        <option value="">{t("queue.any")}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <CabinetShell member={member} active="queue">
      {kpis.length ? (
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {kpis.map((k) => (
            <div key={k.label} className="flex flex-col-reverse rounded-[20px] border border-line bg-surface p-4 shadow-card">
              <dt className="mt-1 text-xs text-ink-soft">{k.label}</dt>
              <dd
                className={`text-[26px] font-extrabold leading-none tabular-nums tracking-[-0.03em] ${k.accent ? "text-brand" : ""}`}
              >
                {k.value}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-2">
        {block(t("queue.burningTitle"), queue.burning, t("queue.burningEmpty"), "bg-warn-soft text-warn")}
        {block(t("queue.riskTitle"), queue.highRisk, t("queue.riskEmpty"), "bg-danger-soft text-danger")}
      </div>

      <section className="flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3">
          <h2 className="flex items-center justify-between text-sm font-bold">
            {t("queue.allTitle")}
            <span className="text-xs font-medium text-stone-500">{t("queue.count", { count: queue.total })}</span>
          </h2>
          {/* GET-форма: фильтры живут в URL, ссылкой можно поделиться */}
          <form className="flex flex-wrap items-end gap-3">
            {select(
              "status",
              t("queue.filterStatus"),
              filters.status,
              STATUSES.map((s) => ({ value: s, label: t(`status.${s}`) })),
            )}
            {select(
              "urgency",
              t("queue.filterUrgency"),
              filters.urgency,
              URGENCIES.map((u) => ({ value: u, label: t(`urgency.${u}`) })),
            )}
            {select(
              "topic",
              t("queue.filterTopic"),
              filters.topic,
              topics.map((tp) => ({ value: tp.slug, label: ru ? tp.nameRu : tp.nameUz })),
            )}
            <button type="submit" className="pr rounded-full bg-brand px-4 py-1.5 text-sm font-bold text-white">
              {t("queue.apply")}
            </button>
            <Link href="/cabinet" className="py-1.5 text-sm text-ink-soft hover:text-stone-900">
              {t("queue.reset")}
            </Link>
          </form>
        </div>
        {queue.items.length ? (
          <ul className="divide-y divide-stone-100">{queue.items.map(row)}</ul>
        ) : (
          <p className="px-4 py-8 text-center text-sm text-ink-soft">{t("queue.empty")}</p>
        )}
        {filters.page > 1 || queue.hasNext ? (
          <nav className="flex justify-between border-t border-line px-4 py-2.5 text-sm font-medium">
            {filters.page > 1 ? (
              <Link href={hrefWith(filters.page - 1)} className="text-brand">
                {t("queue.prev")}
              </Link>
            ) : (
              <span />
            )}
            {queue.hasNext ? (
              <Link href={hrefWith(filters.page + 1)} className="text-brand">
                {t("queue.next")}
              </Link>
            ) : null}
          </nav>
        ) : null}
      </section>
    </CabinetShell>
  );
}
