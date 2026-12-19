import "server-only";
import { sql, type SQL } from "drizzle-orm";
import type { AudienceFilter } from "@/server/ai/audience";
import { keptShare } from "@/server/ai/promise";
import { getDb } from "@/server/db";
import { tashkentToday } from "@/server/ai/heuristics";
import { enoughCases, trendOf, type Trend } from "./metrics";

/**
 * Показатели обзора, которых нет в dashboard.ts: качество ответов (по делу или
 * отписка), выполнение обещанных сроков и всплески жалоб.
 *
 * Как и весь дашборд, считается на лету. Переносы из открытых источников и
 * демо-жалобы исключены, сигналы о сбоях в качество ответов не входят.
 */

async function rows<T>(query: SQL): Promise<T[]> {
  const result = await getDb().execute(query);
  return result.rows as T[];
}

const DAY_MS = 24 * 60 * 60_000;
export const WINDOW_DAYS = 30;
export const TREND_DAYS = 7;

function audienceSql(alias: string, audience: AudienceFilter): string {
  return audience === "all" ? "" : ` and ${alias}.audience = '${audience}'`;
}

/** Живые дела компании: без сигналов, скрытых, переносов и демо. */
const liveCases = (alias: string, audience: AudienceFilter) =>
  sql.raw(
    `${alias}.kind = 'case' and ${alias}.hidden_at is null and ${alias}.source_name is null and ${alias}.is_demo = false${audienceSql(alias, audience)}`,
  );

/**
 * Качество ответов: доля проверенных ответов «по делу». Верстак проверки —
 * reply-check.ts, сюда приходит уже готовый вердикт из messages.check.
 */
export interface ReplyQuality {
  /** Доля «по делу» среди проверенных ответов; null — проверенных мало. */
  share: number | null;
  trend: Trend | null;
  substantive: number;
  clarification: number;
  /** Похоже на отписку. */
  formal: number;
  /** Просят прислать паспорт, карту или код — такой ответ «по делу» не бывает. */
  dataRequest: number;
  checked: number;
}

interface VerdictRow {
  verdict: string;
  n: number;
  week: number;
  prev: number;
}

async function verdicts(
  companyId: string,
  now: Date,
  audience: AudienceFilter,
): Promise<ReplyQuality> {
  const from = new Date(now.getTime() - WINDOW_DAYS * DAY_MS);
  const week = new Date(now.getTime() - TREND_DAYS * DAY_MS);
  const prevWeek = new Date(now.getTime() - 2 * TREND_DAYS * DAY_MS);
  const found = await rows<VerdictRow>(sql`
    select m.check->>'verdict' as verdict,
           count(*)::int as n,
           (count(*) filter (where m.created_at >= ${week}))::int as week,
           (count(*) filter (where m.created_at >= ${prevWeek} and m.created_at < ${week}))::int as prev
    from messages m
    join complaints c on c.id = m.complaint_id
    where c.company_id = ${companyId} and ${liveCases("c", audience)}
      and m.author_type = 'company' and m.visibility = 'public'
      and m.check is not null and m.created_at >= ${from}
    group by m.check->>'verdict'
  `);

  const count = (verdict: string, field: keyof VerdictRow = "n") =>
    Number(found.find((r) => r.verdict === verdict)?.[field] ?? 0);
  const total = found.reduce((sum, r) => sum + r.n, 0);
  const weekTotal = found.reduce((sum, r) => sum + r.week, 0);
  const prevTotal = found.reduce((sum, r) => sum + r.prev, 0);
  const shareIn = (part: number, whole: number) => (enoughCases(whole) ? part / whole : null);

  return {
    share: shareIn(count("substantive"), total),
    trend: trendOf(
      shareIn(count("substantive", "week"), weekTotal),
      shareIn(count("substantive", "prev"), prevTotal),
    ),
    substantive: count("substantive"),
    clarification: count("clarification"),
    formal: count("formal"),
    dataRequest: count("data_request"),
    checked: total,
  };
}

/** «Держит слово»: что стало с обещанными в ответах сроками. */
export interface PromiseStats {
  /** Доля выполненных среди тех, по которым автор ответил; null — ответов мало. */
  share: number | null;
  trend: Trend | null;
  kept: number;
  broken: number;
  /** Срок вышел, автор ещё не сказал, выполнили ли. */
  overdue: number;
  pending: number;
  promised: number;
}

interface PromiseRow {
  kept: number;
  broken: number;
  overdue: number;
  pending: number;
  promised: number;
  week_kept: number;
  week_broken: number;
  prev_kept: number;
  prev_broken: number;
}

async function promises(
  companyId: string,
  now: Date,
  audience: AudienceFilter,
): Promise<PromiseStats> {
  const from = new Date(now.getTime() - WINDOW_DAYS * DAY_MS);
  const week = new Date(now.getTime() - TREND_DAYS * DAY_MS);
  const prevWeek = new Date(now.getTime() - 2 * TREND_DAYS * DAY_MS);
  const today = tashkentToday();
  const found = await rows<PromiseRow>(sql`
    select
      (count(*) filter (where m.promise_kept is true))::int as kept,
      (count(*) filter (where m.promise_kept is false))::int as broken,
      (count(*) filter (where m.promise_kept is null and m.promised_until < ${today}::date))::int as overdue,
      (count(*) filter (where m.promise_kept is null and m.promised_until >= ${today}::date))::int as pending,
      count(*)::int as promised,
      (count(*) filter (where m.promise_kept is true and m.created_at >= ${week}))::int as week_kept,
      (count(*) filter (where m.promise_kept is false and m.created_at >= ${week}))::int as week_broken,
      (count(*) filter (where m.promise_kept is true and m.created_at >= ${prevWeek} and m.created_at < ${week}))::int as prev_kept,
      (count(*) filter (where m.promise_kept is false and m.created_at >= ${prevWeek} and m.created_at < ${week}))::int as prev_broken
    from messages m
    join complaints c on c.id = m.complaint_id
    where c.company_id = ${companyId} and ${liveCases("c", audience)}
      and m.author_type = 'company' and m.promised_until is not null
      and m.created_at >= ${from}
  `);
  const r = found[0] ?? {
    kept: 0, broken: 0, overdue: 0, pending: 0, promised: 0,
    week_kept: 0, week_broken: 0, prev_kept: 0, prev_broken: 0,
  };
  // Доля считается только на ответивших авторах, поэтому порог — по ним же.
  const answered = r.kept + r.broken;
  const share = enoughCases(answered) ? keptShare(r.kept, r.broken) : null;
  const weekShare = enoughCases(r.week_kept + r.week_broken) ? keptShare(r.week_kept, r.week_broken) : null;
  const prevShare = enoughCases(r.prev_kept + r.prev_broken) ? keptShare(r.prev_kept, r.prev_broken) : null;
  return {
    share,
    trend: trendOf(weekShare, prevShare),
    kept: r.kept,
    broken: r.broken,
    overdue: r.overdue,
    pending: r.pending,
    promised: r.promised,
  };
}

/** Всплеск: кластер жалоб на одно и то же, собранный детектором инцидентов. */
export interface Spike {
  id: string;
  topicSlug: string | null;
  topicUz: string | null;
  topicRu: string | null;
  startedAt: Date;
  endedAt: Date | null;
  complaints: number;
  /** Сколько человек нажали «у меня тоже». */
  meToo: number;
  /** Алерт в Telegram уже ушёл. */
  alerted: boolean;
}

interface SpikeRow {
  id: string;
  slug: string | null;
  name_uz: string | null;
  name_ru: string | null;
  started_at: Date;
  ended_at: Date | null;
  complaint_count: number;
  me_too: number;
  alerted_at: Date | null;
}

/** Всплески за окно: сначала незакрытые, потом свежие закрытые. */
async function spikes(companyId: string, now: Date, limit: number): Promise<Spike[]> {
  const from = new Date(now.getTime() - WINDOW_DAYS * DAY_MS);
  const found = await rows<SpikeRow>(sql`
    select i.id as id, t.slug as slug, t.name_uz as name_uz, t.name_ru as name_ru,
           i.started_at as started_at, i.ended_at as ended_at,
           i.complaint_count as complaint_count, i.alerted_at as alerted_at,
           (select count(*)::int from me_too mt where mt.incident_id = i.id) as me_too
    from incidents i
    left join topics t on t.id = i.topic_id
    where i.company_id = ${companyId} and i.started_at >= ${from}
    order by (i.ended_at is null) desc, i.started_at desc
    limit ${limit}
  `);
  return found.map((r) => ({
    id: r.id,
    topicSlug: r.slug,
    topicUz: r.name_uz,
    topicRu: r.name_ru,
    startedAt: r.started_at,
    endedAt: r.ended_at,
    complaints: r.complaint_count,
    meToo: r.me_too,
    alerted: r.alerted_at !== null,
  }));
}

export const SPIKES_SHOWN = 4;

export interface CabinetOverview {
  replies: ReplyQuality;
  promises: PromiseStats;
  spikes: Spike[];
}

export async function getOverview(
  companyId: string,
  now = new Date(),
  audience: AudienceFilter = "all",
): Promise<CabinetOverview> {
  const [replies, promiseStats, spikeRows] = await Promise.all([
    verdicts(companyId, now, audience),
    promises(companyId, now, audience),
    // Всплеск — это сбой: он задевает оба сегмента сразу, срезом его не делим.
    spikes(companyId, now, SPIKES_SHOWN),
  ]);
  return { replies, promises: promiseStats, spikes: spikeRows };
}
