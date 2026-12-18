/**
 * Недельные ряды для дашборда. Недели — с понедельника по времени Ташкента
 * (UTC+5 без перехода на летнее время), как date_trunc('week', ... at time zone 'Asia/Tashkent').
 */

const TASHKENT_OFFSET_MS = 5 * 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

/** Понедельники последних `count` недель (YYYY-MM-DD), старые сначала, текущая — последняя. */
export function weekStarts(now: Date, count: number): string[] {
  const local = new Date(now.getTime() + TASHKENT_OFFSET_MS);
  const sinceMonday = (local.getUTCDay() + 6) % 7;
  const monday = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - sinceMonday * DAY_MS;
  return Array.from({ length: count }, (_, i) =>
    new Date(monday - (count - 1 - i) * 7 * DAY_MS).toISOString().slice(0, 10),
  );
}

/** Неделя (понедельник), в которую попадает дата YYYY-MM-DD. */
export function weekOf(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  const sinceMonday = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - sinceMonday * DAY_MS).toISOString().slice(0, 10);
}

export interface WeeklyRow {
  week: string;
  topic: string | null;
  n: number;
}

export interface WeeklySeries {
  weeks: string[];
  /** Темы по убыванию общего числа; последние — свёрнутые в «прочее» (key = null). */
  topics: { key: string | null; total: number }[];
  /** counts[weekIndex][topicIndex] */
  counts: number[][];
  max: number;
}

/**
 * Сводит строки (неделя, тема, n) в матрицу для стековой диаграммы.
 * Больше `maxTopics` тем — хвост сворачивается в одну группу «прочее/без темы».
 */
export function buildWeeklySeries(rows: WeeklyRow[], weeks: string[], maxTopics = 5): WeeklySeries {
  const totals = new Map<string | null, number>();
  for (const r of rows) totals.set(r.topic, (totals.get(r.topic) ?? 0) + r.n);

  const named = [...totals.entries()]
    .filter(([key]) => key !== null)
    .sort((a, b) => b[1] - a[1]);
  const kept = named.slice(0, maxTopics).map(([key]) => key);
  const keptSet = new Set(kept);
  const rest = rows.filter((r) => !keptSet.has(r.topic)).reduce((s, r) => s + r.n, 0);

  const topics: WeeklySeries["topics"] = kept.map((key) => ({ key, total: totals.get(key) ?? 0 }));
  if (rest > 0) topics.push({ key: null, total: rest });

  const weekIndex = new Map(weeks.map((w, i) => [w, i]));
  const topicIndex = new Map(topics.map((t, i) => [t.key, i]));
  const counts = weeks.map(() => topics.map(() => 0));
  for (const r of rows) {
    const wi = weekIndex.get(r.week);
    const ti = topicIndex.get(keptSet.has(r.topic) ? r.topic : null);
    if (wi === undefined || ti === undefined) continue;
    counts[wi][ti] += r.n;
  }
  const max = Math.max(0, ...counts.map((row) => row.reduce((s, n) => s + n, 0)));
  return { weeks, topics, counts, max };
}
