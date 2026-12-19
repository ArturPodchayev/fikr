import "server-only";
import { and, count, eq, gt, sql } from "drizzle-orm";
import { getDb, schema } from "@/server/db";

/**
 * Лимит голосового ввода на сайте: 10 распознаваний за 10 минут на пользователя.
 * Считаем по тем же событиям аналитики, которые и так пишем, — отдельной таблицы не заводим.
 */
export const WEB_STT_LIMIT = 10;
export const WEB_STT_WINDOW_MS = 10 * 60_000;
export const WEB_STT_EVENT = "web_voice_transcribed";

export function sttLimitHit(recent: number): boolean {
  return recent >= WEB_STT_LIMIT;
}

/** Сколько распознаваний пользователь уже сделал за окно. */
export async function recentWebStt(userId: string, now: Date = new Date()): Promise<number> {
  const [row] = await getDb()
    .select({ value: count() })
    .from(schema.analyticsEvents)
    .where(
      and(
        eq(schema.analyticsEvents.name, WEB_STT_EVENT),
        eq(schema.analyticsEvents.userId, userId),
        gt(schema.analyticsEvents.createdAt, new Date(now.getTime() - WEB_STT_WINDOW_MS)),
        sql`true`,
      ),
    );
  return row?.value ?? 0;
}
