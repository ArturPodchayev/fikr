import "server-only";
import { sql, type SQL } from "drizzle-orm";
import type { AudienceFilter } from "@/server/ai/audience";
import { getDb } from "@/server/db";
import {
  achievementsOf,
  indexMarket,
  levelOf,
  nextAchievement,
  OLD_CASE_DAYS,
  performanceIndex,
  shareOf,
  trendOf,
  type Achievement,
  type IndexInput,
  type Level,
  type Trend,
} from "./metrics";

/**
 * Дашборд компании. Считается на лету из complaints/messages, своих таблиц нет.
 *
 * Во всех метриках 1–5 участвуют только дела (kind = 'case'): сигналы о сбоях
 * компания не обязана разбирать поштучно, они видны лишь в темах недели.
 * Переносы из открытых источников и демо исключены везде.
 */

/** db.execute отдаёт результат pg целиком; нам нужны строки. */
async function rows<T>(query: SQL): Promise<T[]> {
  const result = await getDb().execute(query);
  return result.rows as T[];
}

const DAY_MS = 24 * 60 * 60 * 1000;
export const WINDOW_DAYS = 30;
export const TREND_DAYS = 7;
/** «Ответил за час» и подпись «ответили в первый час». */
export const FAST_REPLY_HOURS = 1;

/**
 * Фильтр сегмента клиента. 'all' — без условия; иначе только свой сегмент,
 * неразмеченные отзывы (audience is null) в срез не попадают.
 */
function audienceSql(alias: string, audience: AudienceFilter): string {
  return audience === "all" ? "" : ` and ${alias}.audience = '${audience}'`;
}

/** Общий фильтр живых дел. Алиас таблицы задаётся снаружи. */
const liveCases = (alias: string, audience: AudienceFilter = "all") => sql.raw(
  `${alias}.kind = 'case' and ${alias}.hidden_at is null and ${alias}.source_name is null and ${alias}.is_demo = false${audienceSql(alias, audience)}`,
);

const liveAny = (alias: string, audience: AudienceFilter = "all") => sql.raw(
  `${alias}.hidden_at is null and ${alias}.source_name is null and ${alias}.is_demo = false${audienceSql(alias, audience)}`,
);

/** Дело открыто, пока компания не ответила или автор не отметил «решено». */
const OPEN = sql.raw(`(c.first_response_at is null or c.status <> 'resolved')`);

export interface PeriodStats {
  cases: number;
  answered: number;
  resolved: number;
  repeats: number;
  medianFirstResponseHours: number | null;
}

interface PeriodRow {
  cases: number;
  answered: number;
  resolved: number;
  repeats: number;
  median_first: number | null;
}

/** Агрегаты по делам компании за окно [from, to). */
async function periodStats(
  companyId: string,
  from: Date,
  to: Date,
  audience: AudienceFilter = "all",
): Promise<PeriodStats> {
  const found = await rows<PeriodRow>(sql`
    select
      count(*)::int as cases,
      (count(*) filter (where c.first_response_at is not null))::int as answered,
      (count(*) filter (where c.status = 'resolved'))::int as resolved,
      (count(*) filter (where exists (
        select 1 from complaints p
        where p.author_id = c.author_id and p.company_id = c.company_id and p.id <> c.id
          and ${liveCases("p", audience)}
          and p.created_at < c.created_at
          and p.created_at >= c.created_at - make_interval(days => ${sql.raw(String(WINDOW_DAYS))})
      )))::int as repeats,
      (percentile_cont(0.5) within group (
        order by extract(epoch from (c.first_response_at - c.created_at)) / 3600.0
      ) filter (where c.first_response_at is not null))::float8 as median_first
    from complaints c
    where c.company_id = ${companyId} and ${liveCases("c", audience)}
      and c.created_at >= ${from} and c.created_at < ${to}
  `);
  const row = found[0];
  return {
    cases: row?.cases ?? 0,
    answered: row?.answered ?? 0,
    resolved: row?.resolved ?? 0,
    repeats: row?.repeats ?? 0,
    medianFirstResponseHours: row?.median_first ?? null,
  };
}

/** Метрика с трендом: value = null — «мало данных». */
export interface Metric {
  value: number | null;
  trend: Trend | null;
  /** Дел, на которых посчитано: для подписи «мало данных». */
  cases: number;
}

export interface TopicBar {
  slug: string | null;
  nameUz: string;
  nameRu: string;
  count: number;
  trend: Trend | null;
}

export interface CompanyRank {
  place: number;
  total: number;
  index: number;
  /** Сдвиг за неделю: +2 — поднялись на две позиции. null — неделю назад в рейтинге не было. */
  shift: number | null;
}

export interface CompanyDashboard {
  open: { total: number; old: number; newThisWeek: number };
  firstResponse: Metric;
  answeredShare: Metric;
  resolvedShare: Metric;
  repeatShare: Metric;
  topics: TopicBar[];
  rank: CompanyRank | null;
  level: Level;
  achievements: Achievement[];
  next: Achievement | null;
  /** Дел за 30 дней — по нему решаем, показывать ли проценты. */
  windowCases: number;
}

interface OpenRow {
  open_total: number;
  open_old: number;
  new_week: number;
}

interface CountersRow {
  replies: number;
  fast_replies: number;
  promises_kept: number;
}

interface TopicRow {
  slug: string | null;
  name_uz: string | null;
  name_ru: string | null;
  now_n: number;
  prev_n: number;
}

interface CategoryRow {
  company_id: string;
  cases: number;
  answered: number;
  resolved: number;
  median_first: number | null;
}

/** Агрегаты по всем компаниям отрасли за окно — для места в рейтинге. */
async function categoryStats(
  categoryId: number,
  from: Date,
  to: Date,
  audience: AudienceFilter = "all",
): Promise<CategoryRow[]> {
  return rows<CategoryRow>(sql`
    select
      co.id as company_id,
      count(c.id)::int as cases,
      (count(c.id) filter (where c.first_response_at is not null))::int as answered,
      (count(c.id) filter (where c.status = 'resolved'))::int as resolved,
      (percentile_cont(0.5) within group (
        order by extract(epoch from (c.first_response_at - c.created_at)) / 3600.0
      ) filter (where c.first_response_at is not null))::float8 as median_first
    from companies co
    left join complaints c on c.company_id = co.id and ${liveCases("c", audience)}
      and c.created_at >= ${from} and c.created_at < ${to}
    where co.category_id = ${categoryId}
    group by co.id
  `);
}

function toIndexInput(row: CategoryRow): IndexInput {
  return {
    cases: row.cases,
    answeredShare: row.cases ? row.answered / row.cases : null,
    resolvedShare: row.answered ? row.resolved / row.answered : null,
    medianFirstResponseHours: row.median_first,
  };
}

/** Место компании в отрасли по индексу. Компании без дел за окно в рейтинг не идут. */
function rankIn(rows: CategoryRow[], companyId: string): { place: number; total: number; index: number } | null {
  const active = rows.filter((r) => r.cases > 0);
  if (!active.length) return null;
  const market = indexMarket(active.map(toIndexInput));
  const scored = active
    .map((r) => ({ id: r.company_id, index: performanceIndex(toIndexInput(r), market) }))
    .sort((a, b) => b.index - a.index || a.id.localeCompare(b.id));
  const idx = scored.findIndex((s) => s.id === companyId);
  if (idx < 0) return null;
  return { place: idx + 1, total: scored.length, index: scored[idx].index };
}

export async function getCompanyDashboard(
  companyId: string,
  categoryId: number,
  now = new Date(),
  /** Срез по сегменту клиента: 'all' — весь кабинет, иначе только физлица или юрлица. */
  audience: AudienceFilter = "all",
): Promise<CompanyDashboard> {
  const windowFrom = new Date(now.getTime() - WINDOW_DAYS * DAY_MS);
  const week = new Date(now.getTime() - TREND_DAYS * DAY_MS);
  const prevWeek = new Date(now.getTime() - 2 * TREND_DAYS * DAY_MS);

  const [openRows, counterRows, topicRows, windowStats, thisWeek, lastWeek, catNow, catPrev] =
    await Promise.all([
      rows<OpenRow>(sql`
        select
          (count(*) filter (where ${OPEN}))::int as open_total,
          (count(*) filter (where ${OPEN} and c.created_at < ${new Date(now.getTime() - OLD_CASE_DAYS * DAY_MS)}))::int as open_old,
          (count(*) filter (where c.created_at >= ${week}))::int as new_week
        from complaints c
        where c.company_id = ${companyId} and ${liveCases("c", audience)}
      `),
      rows<CountersRow>(sql`
        select
          (select count(*)::int from messages m
             join complaints c on c.id = m.complaint_id
            where c.company_id = ${companyId} and ${liveCases("c", audience)}
              and m.author_type = 'company' and m.visibility = 'public') as replies,
          (select count(*)::int from complaints c
            where c.company_id = ${companyId} and ${liveCases("c", audience)}
              and c.first_response_at is not null
              and c.first_response_at - c.created_at < make_interval(hours => ${sql.raw(String(FAST_REPLY_HOURS))})) as fast_replies,
          (select count(*)::int from messages m
             join complaints c on c.id = m.complaint_id
            where c.company_id = ${companyId} and ${liveCases("c", audience)}
              and m.author_type = 'company' and m.promise_kept = true) as promises_kept
      `),
      // Темы недели — вместе с сигналами: тема важна, даже если это сбой, а не дело.
      rows<TopicRow>(sql`
        select
          t.slug as slug, t.name_uz as name_uz, t.name_ru as name_ru,
          (count(*) filter (where c.created_at >= ${week}))::int as now_n,
          (count(*) filter (where c.created_at >= ${prevWeek} and c.created_at < ${week}))::int as prev_n
        from complaints c
        left join topics t on t.id = c.topic_id
        where c.company_id = ${companyId} and ${liveAny("c", audience)} and c.created_at >= ${prevWeek}
        group by t.slug, t.name_uz, t.name_ru
        having count(*) filter (where c.created_at >= ${week}) > 0
        order by count(*) filter (where c.created_at >= ${week}) desc, t.slug
        limit 3
      `),
      periodStats(companyId, windowFrom, now, audience),
      periodStats(companyId, week, now, audience),
      periodStats(companyId, prevWeek, week, audience),
      categoryStats(categoryId, windowFrom, now, audience),
      categoryStats(categoryId, new Date(windowFrom.getTime() - TREND_DAYS * DAY_MS), week, audience),
    ]);

  const open = openRows[0] ?? { open_total: 0, open_old: 0, new_week: 0 };
  const counters = counterRows[0] ?? { replies: 0, fast_replies: 0, promises_kept: 0 };

  const firstResponse: Metric = {
    value: shareOf(0, windowStats.cases) === null ? null : windowStats.medianFirstResponseHours,
    trend: trendOf(
      shareOf(0, thisWeek.cases) === null ? null : thisWeek.medianFirstResponseHours,
      shareOf(0, lastWeek.cases) === null ? null : lastWeek.medianFirstResponseHours,
      "count",
    ),
    cases: windowStats.cases,
  };

  const answeredShare: Metric = {
    value: shareOf(windowStats.answered, windowStats.cases),
    trend: trendOf(shareOf(thisWeek.answered, thisWeek.cases), shareOf(lastWeek.answered, lastWeek.cases)),
    cases: windowStats.cases,
  };

  const resolvedShare: Metric = {
    value: shareOf(windowStats.resolved, windowStats.answered),
    trend: trendOf(
      shareOf(thisWeek.resolved, thisWeek.answered),
      shareOf(lastWeek.resolved, lastWeek.answered),
    ),
    cases: windowStats.answered,
  };

  const repeatShare: Metric = {
    value: shareOf(windowStats.repeats, windowStats.cases),
    trend: trendOf(shareOf(thisWeek.repeats, thisWeek.cases), shareOf(lastWeek.repeats, lastWeek.cases)),
    cases: windowStats.cases,
  };

  const topics: TopicBar[] = topicRows.map((r) => ({
    slug: r.slug,
    nameUz: r.name_uz ?? "",
    nameRu: r.name_ru ?? "",
    count: r.now_n,
    trend: trendOf(r.now_n, r.prev_n, "count"),
  }));

  const nowRank = rankIn(catNow, companyId);
  const prevRank = rankIn(catPrev, companyId);
  const rank: CompanyRank | null = nowRank
    ? { ...nowRank, shift: prevRank ? prevRank.place - nowRank.place : null }
    : null;

  const achievements = achievementsOf({
    replies: counters.replies,
    fastReplies: counters.fast_replies,
    promisesKept: counters.promises_kept,
    openOld: open.open_old,
    openTotal: open.open_total,
  });

  return {
    open: { total: open.open_total, old: open.open_old, newThisWeek: open.new_week },
    firstResponse,
    answeredShare,
    resolvedShare,
    repeatShare,
    topics,
    rank,
    level: levelOf(nowRank?.index ?? 0),
    achievements,
    next: nextAchievement(achievements),
    windowCases: windowStats.cases,
  };
}

/** Облегчённый набор для публичной страницы компании: без открытых, повторов и ачивок. */
export interface PublicCompanyMetrics {
  firstResponse: Metric;
  answeredShare: Metric;
  resolvedShare: Metric;
  topics: TopicBar[];
  rank: CompanyRank | null;
}

export async function getPublicCompanyMetrics(
  companyId: string,
  categoryId: number,
  now = new Date(),
  audience: AudienceFilter = "all",
): Promise<PublicCompanyMetrics> {
  const full = await getCompanyDashboard(companyId, categoryId, now, audience);
  return {
    firstResponse: full.firstResponse,
    answeredShare: full.answeredShare,
    resolvedShare: full.resolvedShare,
    topics: full.topics,
    rank: full.rank,
  };
}
