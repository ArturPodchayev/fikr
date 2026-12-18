/** Ключи единиц: те же, что в словарях `bot.units` и `web.units`. */
export type DurationUnitT = (
  key: "d" | "h" | "m" | "lessThanMinute",
  values?: { n: number },
) => string;

/** «2 ч 15 мин», «3 kun 4 soat»: две старшие единицы, минуты только если меньше суток. */
export function formatDurationWith(t: DurationUnitT, ms: number): string {
  const totalMinutes = Math.floor(Math.max(0, ms) / 60_000);
  if (totalMinutes < 1) return t("lessThanMinute");

  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;

  const parts: string[] = [];
  if (days) parts.push(t("d", { n: days }));
  if (hours) parts.push(t("h", { n: hours }));
  if (minutes && !days) parts.push(t("m", { n: minutes }));
  return parts.slice(0, 2).join(" ");
}

export const HOUR_MS = 60 * 60_000;
