/**
 * Лимиты бота перед запуском на реальных людях. Чистые функции: время передаётся явно.
 * Жалобы считаем по БД (на аккаунт), сообщения и LLM-вызовы — по сессии (Postgres).
 */

export const LIMITS = {
  complaintsPerHour: 5,
  complaintsPerDay: 15,
  /** LLM/vision-вызовов на человека; сверх — эвристики, скриншот просто прикладывается. */
  llmPerHour: 20,
  llmPerDay: 60,
  /** Антифлуд: сообщений за окно. */
  floodMessages: 20,
  floodWindowMs: 60_000,
} as const;

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

export type ComplaintLimit = "hour" | "day";

export function complaintLimitHit(counts: { hour: number; day: number }): ComplaintLimit | null {
  if (counts.day >= LIMITS.complaintsPerDay) return "day";
  if (counts.hour >= LIMITS.complaintsPerHour) return "hour";
  return null;
}

function within(times: number[] | undefined, now: number, windowMs: number): number[] {
  return (times ?? []).filter((t) => now - t < windowMs && t <= now);
}

/** Берёт один LLM-вызов из бюджета. false — бюджет исчерпан, работаем без LLM. */
export function takeLlmBudget(state: { llmCalls?: number[] }, now: number): boolean {
  const day = within(state.llmCalls, now, DAY);
  const hour = within(day, now, HOUR);
  if (day.length >= LIMITS.llmPerDay || hour.length >= LIMITS.llmPerHour) {
    state.llmCalls = day;
    return false;
  }
  state.llmCalls = [...day, now];
  return true;
}

export type FloodVerdict = "ok" | "warn" | "drop";

/** Антифлуд: сверх лимита один раз предупреждаем, дальше молча пропускаем до конца окна. */
export function floodCheck(state: { msgTimes?: number[]; floodWarnedAt?: number }, now: number): FloodVerdict {
  const times = within(state.msgTimes, now, LIMITS.floodWindowMs);
  if (times.length >= LIMITS.floodMessages) {
    state.msgTimes = times;
    if (state.floodWarnedAt && now - state.floodWarnedAt < LIMITS.floodWindowMs) return "drop";
    state.floodWarnedAt = now;
    return "warn";
  }
  state.msgTimes = [...times, now];
  return "ok";
}
