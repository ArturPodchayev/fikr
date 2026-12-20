import { Suspense, type CSSProperties } from "react";
import { connection } from "next/server";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { QuoteList } from "@/components/cabinet/market-blocks";
import { StoreReply } from "@/components/cabinet/store-reply";
import { getStoreReviews } from "@/server/cabinet/market";
import { RiskBadges, StatusPill } from "@/components/cabinet/badges";
import { LiveTimer } from "@/components/cabinet/live-timer";
import { CabinetShell, CabinetSkeleton } from "@/components/cabinet/shell";
import { Link } from "@/i18n/navigation";
import { EAGER_ITEMS, stepIndex } from "@/lib/motion";
import { requestNow } from "@/server/public/time";
import {
  getQueue,
  STATUSES,
  topicsForCompany,
  URGENCIES,
  type QueueFilters,
  type QueueItem,
} from "@/server/cabinet/queue";
import { audienceFromQuery } from "@/server/ai/audience";
import { requireMember, toLocale } from "../guard";

type Props = PageProps<"/[locale]/cabinet/queue">;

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
  const audience = audienceFromQuery(sp.aud, member.defaultAudience);
  const topics = await topicsForCompany(member.companyId);
  const filters: QueueFilters = {
    status: pick(sp.status, STATUSES),
    urgency: pick(sp.urgency, URGENCIES),
    topic: pick(sp.topic, topics.map((tp) => tp.slug)),
    page: Math.max(1, Number(sp.page) || 1),
    audience,
  };
  const [queue, storeReviews] = await Promise.all([
    getQueue(member.companyId, filters),
    getStoreReviews(member.companyId),
  ]);
  const tm = await getTranslations("cabinet.market");
  const format = await getFormatter();
  const fullDay = (date: string) =>
    format.dateTime(new Date(`${date}T00:00:00Z`), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

  const t = await getTranslations("cabinet");
  const replyLabels = {
    draft: t("queue.storeDraft"),
    drafting: t("queue.storeDrafting"),
    failed: t("queue.storeFailed"),
    copy: t("queue.storeCopy"),
    copied: t("queue.storeCopied"),
    open: t("queue.storeReply"),
  };
  const now = await requestNow();
  const ru = locale === "ru";

  const hrefWith = (page: number) => {
    const q = new URLSearchParams({ aud: audience });
    if (filters.status) q.set("status", filters.status);
    if (filters.urgency) q.set("urgency", filters.urgency);
    if (filters.topic) q.set("topic", filters.topic);
    if (page > 1) q.set("page", String(page));
    const s = q.toString();
    return s ? `/cabinet/queue?${s}` : "/cabinet/queue";
  };

  const row = (c: QueueItem, i = 0) => (
    <li
      key={c.id}
      className={i < EAGER_ITEMS ? "rz" : "rv rv-d"}
      style={{ "--i": stepIndex(i) } as CSSProperties}
    >
      <Link
        href={`/cabinet/c/${c.number}`}
        className="flex flex-col gap-1.5 px-4 py-3 transition-colors hover:bg-surface-soft sm:flex-row sm:items-start sm:gap-4"
      >
        <span className="w-14 shrink-0 pt-0.5 text-sm tabular-nums text-ink-faint">#{c.number}</span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold">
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
    <section className="rz flex flex-col overflow-hidden rounded-[12px] border border-line bg-surface">
      <h2 className="flex items-center justify-between border-b border-line px-5 py-3 text-sm font-semibold">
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
        <ul className="divide-y divide-line">{items.slice(0, TOP_BLOCK_SIZE).map(row)}</ul>
      ) : (
        <p className="px-5 py-6 text-sm text-ink-soft">{empty}</p>
      )}
    </section>
  );

  const select = (name: string, label: string, value: string | undefined, options: { value: string; label: string }[]) => (
    <label className="flex min-w-0 flex-col gap-1 text-xs font-semibold text-ink-soft">
      {label}
      <select
        name={name}
        defaultValue={value ?? ""}
        className="h-11 min-w-0 rounded-[10px] border border-line-strong bg-surface px-3 text-sm font-semibold text-foreground transition-colors hover:border-foreground"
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
    <CabinetShell member={member} active="queue" audience={audience}>
      <div data-tour="queue" className={`grid gap-4 ${queue.highRisk.length ? "lg:grid-cols-2" : ""}`}>
        {block(t("queue.burningTitle"), queue.burning, t("queue.burningEmpty"), "bg-warn-soft text-warn")}
        {queue.highRisk.length
          ? block(t("queue.riskTitle"), queue.highRisk, t("queue.riskEmpty"), "bg-danger-soft text-danger")
          : null}
      </div>

      <section className="rv flex flex-col overflow-hidden rounded-[12px] border border-line bg-surface">
        <div className="flex flex-col gap-3 border-b border-line px-5 py-4">
          <h2 className="flex items-center justify-between text-lg font-semibold tracking-[-0.02em]">
            {t("queue.allTitle")}
            <span className="text-xs font-semibold text-ink-soft">{t("queue.count", { count: queue.total })}</span>
          </h2>
          {/* GET-форма: фильтры живут в URL, ссылкой можно поделиться */}
          <form className="flex flex-wrap items-end gap-3">
            {/* Срез по сегменту задаёт шапка: форма фильтров его не теряет. */}
            <input type="hidden" name="aud" value={audience} />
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
            <button type="submit" className="pr h-11 rounded-[10px] bg-primary px-5 text-sm font-semibold text-primary-ink">
              {t("queue.apply")}
            </button>
            {filters.status || filters.urgency || filters.topic ? (
              <Link
                href={`/cabinet/queue?aud=${audience}`}
                className="pr flex h-10 items-center text-sm font-semibold text-ink-soft hover:text-foreground"
              >
                {t("queue.reset")}
              </Link>
            ) : null}
          </form>
        </div>
        {queue.items.length ? (
          <ul className="divide-y divide-line">{queue.items.map(row)}</ul>
        ) : (
          <p className="px-4 py-8 text-center text-sm text-ink-soft">{t("queue.empty")}</p>
        )}
        {filters.page > 1 || queue.hasNext ? (
          <nav className="flex justify-between border-t border-line px-4 py-2.5 text-sm font-medium">
            {filters.page > 1 ? (
              <Link href={hrefWith(filters.page - 1)} className="text-accent">
                {t("queue.prev")}
              </Link>
            ) : (
              <span />
            )}
            {queue.hasNext ? (
              <Link href={hrefWith(filters.page + 1)} className="text-accent">
                {t("queue.next")}
              </Link>
            ) : null}
          </nav>
        ) : null}
      </section>
      {storeReviews.length ? (
        <section className="rv flex flex-col gap-3 rounded-[12px] border border-line bg-surface px-5 py-4">
          <h2 className="flex items-center justify-between text-lg font-semibold tracking-[-0.02em]">
            {t("queue.storeTitle")}
            <span className="text-xs font-semibold text-ink-soft">{t("queue.count", { count: storeReviews.length })}</span>
          </h2>
          <p className="text-sm text-ink-soft">{t("queue.storeNote")}</p>
          <QuoteList
            quotes={storeReviews}
            empty=""
            openLabel={tm("openInStore")}
            dateOf={fullDay}
            extra={(q) => <StoreReply review={q.text} url={q.url} labels={replyLabels} />}
          />
        </section>
      ) : null}
    </CabinetShell>
  );
}
