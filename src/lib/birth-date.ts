/**
 * Маска даты рождения ДД.ММ.ГГГГ для цифровой клавиатуры (на iPhone точки нет).
 * Точки подставляются сами, backspace проходит сквозь точку, вставка
 * «01.02.1990» и «01021990» работает одинаково. Чистые функции.
 */

export const BIRTH_DATE_PLACEHOLDER = "ДД.ММ.ГГГГ";
export const MIN_AGE_YEARS = 14;

export function digitsOf(value: string): string {
  return value.replace(/\D/g, "").slice(0, 8);
}

/** Цифры → ДД.ММ.ГГГГ: точка появляется, как только она нужна. */
export function formatBirthDate(digits: string): string {
  const d = digitsOf(digits);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}.${d.slice(2)}`;
  return `${d.slice(0, 2)}.${d.slice(2, 4)}.${d.slice(4)}`;
}

/**
 * Новое значение поля. previous нужен, чтобы backspace на точке стирал
 * цифру перед ней, а не возвращал точку обратно.
 */
export function maskBirthDate(next: string, previous = ""): string {
  const digits = digitsOf(next);
  const deleting = next.length < previous.length;
  // Стёрли точку: убираем и цифру перед ней.
  if (deleting && digitsOf(previous) === digits && digits.length) {
    return formatBirthDate(digits.slice(0, -1));
  }
  return formatBirthDate(digits);
}

export interface BirthDateParts {
  day: number;
  month: number;
  year: number;
}

/** null — дата неполная или несуществующая (31.02.1990, 00.00.0000). */
export function parseBirthDate(value: string): BirthDateParts | null {
  const d = digitsOf(value);
  if (d.length !== 8) return null;
  const day = Number(d.slice(0, 2));
  const month = Number(d.slice(2, 4));
  const year = Number(d.slice(4));
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day ||
    year < 1900
  ) {
    return null;
  }
  return { day, month, year };
}

export type BirthDateError = "incomplete" | "invalid" | "too_young";

/** Что не так с датой: null — всё в порядке. */
export function birthDateError(value: string, now: Date = new Date()): BirthDateError | null {
  const digits = digitsOf(value);
  if (digits.length < 8) return "incomplete";
  const parts = parseBirthDate(value);
  if (!parts) return "invalid";
  const born = Date.UTC(parts.year, parts.month - 1, parts.day);
  if (born > now.getTime()) return "invalid";
  const adult = Date.UTC(parts.year + MIN_AGE_YEARS, parts.month - 1, parts.day);
  return adult > now.getTime() ? "too_young" : null;
}
