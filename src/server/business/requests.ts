import "server-only";
import { and, eq, gte, sql } from "drizzle-orm";
import { track } from "@/server/analytics";
import { superadminIds } from "@/server/admin/access";
import { getDb, schema } from "@/server/db";
import { safeSend } from "@/server/notify/telegram";

/**
 * Заявка компании на доступ в кабинет с лендинга /business.
 *
 * Отдельной таблицы нет: заявка — это событие, и живёт она в analytics_events
 * (там же, где остальная воронка), а людям уходит сообщением в Telegram.
 * Некому принять заявку (нет токена бота или пуст SUPERADMIN_TG_IDS) — форму
 * не показываем вовсе: «как будто отправили» здесь не бывает.
 */

export const EVENT = "business_request_sent";
export const MAX_FIELD = 120;
/** Заявок в час со всего сайта: защита от залива формы. */
const PER_HOUR = 20;

export interface AccessRequest {
  company: string;
  name: string;
  telegram: string;
}

export type RequestResult = "sent" | "unavailable" | "limited" | "failed";

/** Есть ли кому принять заявку. По этому флагу решаем, показывать ли форму. */
export function requestsEnabled(): boolean {
  return superadminIds().length > 0;
}

/** @ перед именем необязателен, ссылку t.me тоже принимаем. */
export function normalizeTelegram(value: string): string | null {
  const handle = value
    .trim()
    .replace(/^https?:\/\/(t\.me|telegram\.me)\//i, "")
    .replace(/^@/, "")
    .replace(/\/$/, "");
  return /^[A-Za-z0-9_]{4,32}$/.test(handle) ? `@${handle}` : null;
}

async function recentCount(): Promise<number> {
  const [row] = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.analyticsEvents)
    .where(
      and(
        eq(schema.analyticsEvents.name, EVENT),
        gte(schema.analyticsEvents.createdAt, new Date(Date.now() - 60 * 60 * 1000)),
      ),
    );
  return row?.n ?? 0;
}

/**
 * Пишет заявку в журнал событий и шлёт её суперадминам. "failed" — не дошла
 * ни до кого: на форме честно просим написать боту.
 */
export async function sendAccessRequest(input: AccessRequest): Promise<RequestResult> {
  const ids = superadminIds();
  if (!ids.length) return "unavailable";
  if (await recentCount() >= PER_HOUR) return "limited";

  await track({
    name: EVENT,
    anonId: `business:${input.telegram}`,
    source: "web",
    props: { company: input.company, name: input.name, telegram: input.telegram },
  });

  const text = [
    "Заявка на кабинет компании",
    `Компания: ${input.company}`,
    `Имя: ${input.name}`,
    `Telegram: ${input.telegram}`,
  ].join("\n");
  const sent = await Promise.all(ids.map((id) => safeSend(id, text)));
  return sent.some(Boolean) ? "sent" : "failed";
}
