/**
 * Благодарности («Спасибо»). Их легко накрутить, поэтому в рейтинг и карму идут
 * только проверяемые: от подтверждённого автора и не чаще одной в неделю на компанию.
 * Остальные публикуются и видны людям, но на цифры компании не влияют.
 * Чистые функции — правила видны и тестируемы.
 */

import type { TrustLevel } from "@/server/identity/trust";

/** Одна зачтённая благодарность на компанию за этот срок. */
export const THANKS_COOLDOWN_DAYS = 7;
/** Карма за зачтённую благодарность — меньше, чем за решённое дело (KARMA.resolved = 10). */
export const KARMA_THANKS = 2;

const DAY_MS = 24 * 60 * 60_000;

/**
 * Благодарность от анонимного телеграм-аккаунта в рейтинг не идёт:
 * «спасибо» должно стоить столько же, сколько жалоба того же автора.
 */
export function thanksCountsForRating(trustLevel: TrustLevel): boolean {
  return trustLevel !== "telegram";
}

/** Прошла ли неделя с прошлой зачтённой благодарности этого автора этой компании. */
export function thanksCooldownPassed(
  lastCountedAt: Date | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!lastCountedAt) return true;
  return now.getTime() - lastCountedAt.getTime() >= THANKS_COOLDOWN_DAYS * DAY_MS;
}

export interface ThanksCountInput {
  trustLevel: TrustLevel;
  /** Когда этот автор в прошлый раз сказал спасибо этой же компании. */
  lastThanksAt?: Date | null;
  now?: Date;
}

/** Идёт ли эта благодарность в карму и рейтинг компании. */
export function thanksCounts(input: ThanksCountInput): boolean {
  return (
    thanksCountsForRating(input.trustLevel) &&
    thanksCooldownPassed(input.lastThanksAt, input.now ?? new Date())
  );
}
