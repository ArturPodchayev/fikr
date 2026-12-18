/**
 * «Держит слово»: состояние обещанного срока считается при чтении (без cron).
 * pending — срок не вышел; overdue — вышел, автор ещё не ответил «Выполнили?»;
 * kept / broken — ответ автора.
 */
export type PromiseState = "pending" | "overdue" | "kept" | "broken";

export function promiseState(
  promisedUntil: string | null | undefined,
  kept: boolean | null | undefined,
  today: string,
): PromiseState | null {
  if (!promisedUntil) return null;
  if (kept === true) return "kept";
  if (kept === false) return "broken";
  return promisedUntil < today ? "overdue" : "pending";
}

/** Доля сдержанных обещаний среди тех, по которым автор ответил; null — ответов нет. */
export function keptShare(kept: number, broken: number): number | null {
  return kept + broken > 0 ? kept / (kept + broken) : null;
}
