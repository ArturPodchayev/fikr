/**
 * Состояние плитки банка на «Пульсе рынка». Чистая функция: считается при
 * чтении, как и все таймеры площадки (cron нет).
 *
 * silent   — есть отзыв без ответа дольше суток: банк молчит;
 * waiting  — есть отзыв без ответа, но меньше суток: таймер тикает;
 * answered — на все отзывы ответили (или автор отметил «решено»);
 * quiet    — отзывов через fikrhaq ещё нет.
 */
export type PulseState = "silent" | "waiting" | "answered" | "quiet";

export const SILENT_AFTER_MS = 24 * 60 * 60_000;

export function pulseState(
  bank: { cases: number; open: number; oldestOpenAt: string | null },
  now: number,
): PulseState {
  if (bank.cases === 0) return "quiet";
  if (bank.open > 0) {
    const since = bank.oldestOpenAt ? new Date(bank.oldestOpenAt).getTime() : now;
    return now - since >= SILENT_AFTER_MS ? "silent" : "waiting";
  }
  return "answered";
}

/** Порядок важности для сцены: горящие банки заметнее, но сетка не прыгает — см. сортировку в pulse.ts. */
export const STATE_ORDER: Record<PulseState, number> = { silent: 0, waiting: 1, answered: 2, quiet: 3 };
