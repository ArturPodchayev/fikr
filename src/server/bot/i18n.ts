import { createTranslator } from "use-intl/core";
import ru from "../../../messages/ru.json";
import uz from "../../../messages/uz.json";

/**
 * Тексты бота из тех же словарей, что и сайт (namespace "bot").
 * use-intl/core — без React, работает и в webhook на Vercel, и в long polling.
 */

export const BOT_LANGS = ["uz", "ru"] as const;
export type BotLang = (typeof BOT_LANGS)[number];

const MESSAGES = { uz, ru } as const;

export function isBotLang(value: unknown): value is BotLang {
  return value === "uz" || value === "ru";
}

/**
 * Язык по умолчанию — узбекский, для всех. Язык клиента Telegram не спрашиваем:
 * у большинства в Узбекистане интерфейс русский или английский, а говорят они
 * по-узбекски. Язык выбирает человек сам на первом /start (и меняет через /lang).
 */
export const DEFAULT_BOT_LANG: BotLang = "uz";

export function botT(lang: BotLang) {
  return createTranslator({
    locale: lang,
    messages: MESSAGES[lang],
    namespace: "bot",
    timeZone: "Asia/Tashkent",
  });
}

export type BotT = ReturnType<typeof botT>;

/** «2 ч 15 мин», «3 kun 4 soat». Показываем две старшие единицы. */
export function formatDuration(t: BotT, ms: number): string {
  const totalMinutes = Math.floor(Math.max(0, ms) / 60_000);
  if (totalMinutes < 1) return t("units.lessThanMinute");

  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;

  const parts: string[] = [];
  if (days) parts.push(t("units.d", { n: days }));
  if (hours) parts.push(t("units.h", { n: hours }));
  if (minutes && !days) parts.push(t("units.m", { n: minutes }));
  return parts.slice(0, 2).join(" ");
}

/** Все кнопки меню на обоих языках — чтобы понять нажатие независимо от языка сессии. */
export function menuLabels(key: "new" | "my" | "now" | "language"): string[] {
  return BOT_LANGS.map((lang) => botT(lang)(`menu.${key}`));
}
