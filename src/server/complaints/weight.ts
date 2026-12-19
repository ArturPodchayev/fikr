/**
 * Вес дела: чем больше проверяемых фактов, тем выше отзыв в ленте.
 * Наверх поднимает не громкость, а то, что можно проверить: сумма, дата события,
 * приложенный чек, канал, подтверждённость автора и сколько людей сказали «у меня так же».
 * Чистые функции — правила видны, тестируемы и одинаковы в SQL и в UI.
 */

import type { TrustLevel } from "@/server/identity/trust";

export type CaseSource = "web" | "bot" | "tma";

export interface CaseFacts {
  /** Сумма спора в сумах (из текста/риск-флагов). null — не названа. */
  amountUzs?: number | null;
  /** Названа дата события («вчера», «3 декабря»). */
  hasIncidentDate?: boolean;
  /** Приложен чек, скриншот или голосовое — то, что можно посмотреть. */
  hasEvidence?: boolean;
  /** Автор сказал, чего хочет от компании. */
  hasAsk?: boolean;
  /** Уровень доверия автора: telegram → phone → myid → able. */
  trustLevel?: TrustLevel;
  source?: CaseSource;
  /** Сколько людей отметили «у меня так же». */
  meToo?: number;
}

/** Максимальные вклады фактов. Сумма максимумов — 100. */
export const WEIGHT = {
  amount: 30,
  evidence: 20,
  meToo: 15,
  trust: { telegram: 0, phone: 8, myid: 14, able: 18 },
  incidentDate: 8,
  ask: 6,
  source: { web: 0, bot: 3, tma: 3 },
} as const;

/** Меньше этой суммы вес не даёт (бытовая мелочь), выше потолка — максимум. */
export const AMOUNT_FLOOR_UZS = 50_000;
export const AMOUNT_FULL_UZS = 50_000_000;
/** Столько «у меня так же» дают максимум. */
export const ME_TOO_FULL = 20;

function clamp01(x: number): number {
  return Math.min(1, Math.max(0, x));
}

/** Сумма спора → 0..1 по логарифму: 50 тыс → 0, 50 млн и выше → 1. */
export function amountShare(amountUzs: number | null | undefined): number {
  if (!amountUzs || !Number.isFinite(amountUzs) || amountUzs <= AMOUNT_FLOOR_UZS) return 0;
  return clamp01(
    Math.log(amountUzs / AMOUNT_FLOOR_UZS) / Math.log(AMOUNT_FULL_UZS / AMOUNT_FLOOR_UZS),
  );
}

/** «У меня так же» → 0..1: один дублёр уже заметен, 20 и больше — максимум. */
export function meTooShare(meToo: number | null | undefined): number {
  if (!meToo || meToo <= 0) return 0;
  return clamp01(Math.log1p(meToo) / Math.log1p(ME_TOO_FULL));
}

/** Вес дела 0..100. Одинаковые факты — одинаковый вес, независимо от текста. */
export function caseWeight(f: CaseFacts): number {
  const score =
    WEIGHT.amount * amountShare(f.amountUzs) +
    WEIGHT.meToo * meTooShare(f.meToo) +
    (f.hasEvidence ? WEIGHT.evidence : 0) +
    (f.hasIncidentDate ? WEIGHT.incidentDate : 0) +
    (f.hasAsk ? WEIGHT.ask : 0) +
    WEIGHT.trust[f.trustLevel ?? "telegram"] +
    WEIGHT.source[f.source ?? "web"];
  return Math.round(score * 10) / 10;
}

/** Из чего сложился вес — для подсказки «почему это вверху». */
export function weightReasons(f: CaseFacts): string[] {
  const out: string[] = [];
  if (amountShare(f.amountUzs) > 0) out.push("amount");
  if (f.hasEvidence) out.push("evidence");
  if (f.hasIncidentDate) out.push("date");
  if ((f.meToo ?? 0) > 0) out.push("meToo");
  if ((f.trustLevel ?? "telegram") !== "telegram") out.push("trust");
  return out;
}

/**
 * Порядок в ленте: вес дела, затухающий со временем (свежее — выше при равных фактах).
 * База 1 держит вес ненулевым в первый час, степень 0.6 — лента не застывает,
 * но и дело с чеком не тонет под парой свежих «ужасный банк».
 */
export const FRESHNESS_POWER = 0.6;

export function feedRank(weight: number, ageHours: number): number {
  return (weight + 1) / Math.pow(Math.max(0, ageHours) + 1, FRESHNESS_POWER);
}
