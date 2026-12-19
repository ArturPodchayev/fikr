import "server-only";
import { and, count, eq, gt } from "drizzle-orm";
import { LIMITS } from "@/server/bot/limits";
import { getDb, schema } from "@/server/db";

/**
 * Бюджет LLM на человека в веб-форме — тот же, что у бота (LIMITS.llmPerHour).
 * Считаем по событиям аналитики, которые и так пишем: отдельной таблицы нет.
 */
export const WEB_ANALYZE_EVENT = "complaint_classified";
export const WEB_ANALYZE_WINDOW_MS = 60 * 60_000;

export function analyzeBudgetSpent(recent: number): boolean {
  return recent >= LIMITS.llmPerHour;
}

export async function recentWebAnalyses(userId: string, now: Date = new Date()): Promise<number> {
  const [row] = await getDb()
    .select({ value: count() })
    .from(schema.analyticsEvents)
    .where(
      and(
        eq(schema.analyticsEvents.name, WEB_ANALYZE_EVENT),
        eq(schema.analyticsEvents.userId, userId),
        eq(schema.analyticsEvents.source, "web"),
        gt(schema.analyticsEvents.createdAt, new Date(now.getTime() - WEB_ANALYZE_WINDOW_MS)),
      ),
    );
  return row?.value ?? 0;
}
