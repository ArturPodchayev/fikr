/**
 * Правила страниц возврата Able ID (/able/done, /able/error).
 * Able редиректит на два статических URL без параметров, поэтому язык, ссылки
 * и поведение считаем по последней попытке пользователя.
 */

export type AbleResultLocale = "uz" | "ru";
/** Что показываем: проверено ✓ / ждём результат / ошибка. */
export type AbleOutcome = "passed" | "waiting" | "failed";

/** Язык страницы — язык попытки; без попытки остаётся cookie, иначе uz. */
export function ableResultLocale(
  attemptLang: string | null | undefined,
  cookieLocale: string | null | undefined,
): AbleResultLocale {
  if (attemptLang === "ru" || attemptLang === "uz") return attemptLang;
  return cookieLocale === "ru" ? "ru" : "uz";
}

/**
 * Статус попытки + на какой из двух URL вернул Able.
 * На /able/error ждать нечего, кроме ещё не дошедшего вебхука.
 */
export function ableOutcome(
  status: "pending" | "passed" | "failed" | "expired" | null,
  kind: "done" | "error",
): AbleOutcome {
  if (status === "passed") return "passed";
  if (status === "pending") return "waiting";
  if (status === null) return kind === "done" ? "waiting" : "failed";
  return "failed";
}

/** Кнопки возврата: мини-апп на профиле и обычный сайт. */
export function ableReturnLinks(opts: {
  bot: string | null | undefined;
  locale: AbleResultLocale;
}): { telegram: string | null; site: string } {
  const site = opts.locale === "ru" ? "/ru/me" : "/me";
  return { telegram: opts.bot ? `https://t.me/${opts.bot}?startapp=me` : null, site };
}

/** Проверку начинали на сайте и она прошла — человека возвращаем в профиль сами. */
export function ableAutoRedirect(channel: string | null | undefined, outcome: AbleOutcome): boolean {
  return channel === "web" && outcome === "passed";
}

/** Пауза перед авто-переходом, мс: успели прочитать «проверено». */
export const ABLE_REDIRECT_DELAY_MS = 2000;
/** Опрос статуса, пока идёт вебхук. */
export const ABLE_POLL_INTERVAL_MS = 2000;
export const ABLE_POLL_TIMEOUT_MS = 30_000;
