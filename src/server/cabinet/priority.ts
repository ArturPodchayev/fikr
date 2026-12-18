import type { RiskFlags } from "@/server/db/schema";

/**
 * Приоритизация очереди кабинета. Чистые функции: правила видны,
 * тестируемы и одинаковы для страницы, алертов и дашбордов.
 */

/** Сумма, начиная с которой жалоба считается высокорисковой. */
export const HIGH_RISK_AMOUNT_UZS = 1_000_000;

export type RiskReason = "urgency" | "fraud" | "regulator" | "churn" | "amount";

export interface PriorityInput {
  status: string;
  urgency: string;
  riskFlags: RiskFlags | null;
  /** complaints.amount (numeric приходит строкой) */
  amount: string | number | null;
  createdAt: Date;
  firstResponseAt: Date | null;
}

/** Компании ещё есть что делать: ответить или довести до решения. */
export function isOpen(c: Pick<PriorityInput, "status">): boolean {
  return c.status === "new" || c.status === "in_progress" || c.status === "not_resolved";
}

/** Сумма из колонки amount или из risk_flags.amountUzs — берём большую. */
export function amountUzs(c: Pick<PriorityInput, "amount" | "riskFlags">): number | null {
  const fromColumn = c.amount === null ? NaN : Number(c.amount);
  const fromFlags = c.riskFlags?.amountUzs ?? NaN;
  const best = Math.max(Number.isFinite(fromColumn) ? fromColumn : -1, Number.isFinite(fromFlags) ? fromFlags : -1);
  return best >= 0 ? best : null;
}

export function riskReasons(c: PriorityInput): RiskReason[] {
  const reasons: RiskReason[] = [];
  if (c.urgency === "high" || c.urgency === "critical") reasons.push("urgency");
  if (c.riskFlags?.fraud) reasons.push("fraud");
  if (c.riskFlags?.regulator) reasons.push("regulator");
  if (c.riskFlags?.churn) reasons.push("churn");
  const amount = amountUzs(c);
  if (amount !== null && amount >= HIGH_RISK_AMOUNT_UZS) reasons.push("amount");
  return reasons;
}

/** «Горящая»: открытая жалоба, на которую компания ещё не ответила. */
export function isBurning(c: PriorityInput): boolean {
  return !c.firstResponseAt && (c.status === "new" || c.status === "in_progress");
}

export function isHighRisk(c: PriorityInput): boolean {
  return isOpen(c) && riskReasons(c).length > 0;
}

/** Цвет таймера: до 4 ч — спокойно, до суток — внимание, дальше — горит, с 3 дней — грозит обращением в ЦБ. */
export type TimerLevel = "ok" | "warn" | "hot" | "critical";

const HOUR = 60 * 60_000;
export function timerLevel(waitingMs: number): TimerLevel {
  if (waitingMs < 4 * HOUR) return "ok";
  if (waitingMs < 24 * HOUR) return "warn";
  if (waitingMs < 72 * HOUR) return "hot";
  return "critical";
}

const URGENCY_WEIGHT: Record<string, number> = { critical: 3, high: 2, normal: 1, low: 0 };

/**
 * Верхние блоки очереди. Горящие — самые старые первыми (дольше всех ждут).
 * Высокий риск — сначала по числу причин и срочности, затем по возрасту;
 * горящие сюда тоже попадают: риск важнее дубля.
 */
export function splitQueue<T extends PriorityInput>(items: T[]): { burning: T[]; highRisk: T[] } {
  const byAge = (a: T, b: T) => a.createdAt.getTime() - b.createdAt.getTime();
  const burning = items.filter(isBurning).sort(byAge);
  const highRisk = items
    .filter(isHighRisk)
    .sort(
      (a, b) =>
        riskReasons(b).length - riskReasons(a).length ||
        (URGENCY_WEIGHT[b.urgency] ?? 0) - (URGENCY_WEIGHT[a.urgency] ?? 0) ||
        byAge(a, b),
    );
  return { burning, highRisk };
}
