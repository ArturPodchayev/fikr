/** Сколько дней молчания компании, прежде чем предлагать обращение к регулятору. */
export const SILENCE_DAYS_FOR_APPEAL = 3;
const DAY_MS = 24 * 60 * 60_000;

export interface SilenceCheck {
  createdAt: Date;
  firstResponseAt: Date | null;
  status: string;
  hiddenAt: Date | null;
}

/** Компания молчит >= 3 дней по открытой жалобе. Чистая функция — для бота, сайта и тестов. */
export function isSilentTooLong(c: SilenceCheck, now = new Date()): boolean {
  if (c.firstResponseAt || c.hiddenAt) return false;
  if (c.status !== "new" && c.status !== "in_progress") return false;
  return now.getTime() - c.createdAt.getTime() >= SILENCE_DAYS_FOR_APPEAL * DAY_MS;
}

export function daysSince(date: Date, now = new Date()): number {
  return Math.floor((now.getTime() - date.getTime()) / DAY_MS);
}
