import { createTranslator } from "use-intl/core";
import { describe, expect, it } from "vitest";
import ru from "../../../messages/ru.json";
import uz from "../../../messages/uz.json";
import { botT, formatDuration } from "./i18n";

type Tree = { [key: string]: string | Tree };

function leafPaths(tree: Tree, prefix = ""): string[] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === "string"
      ? [`${prefix}${key}`]
      : leafPaths(value, `${prefix}${key}.`),
  );
}

// Значения для всех плейсхолдеров, которые встречаются в словарях.
const VALUES = {
  name: "Artur",
  count: 3,
  max: 3,
  n: 2,
  number: 42,
  url: "https://fikr.uz/c/42",
  text: "matn",
  query: "tbc",
  company: "TBC Bank",
  amount: "1 500 000",
  list: "x",
  status: "s",
  timer: "t",
  time: "2 ч",
  topic: "Перевод",
  urgency: "высокая",
  level: "высокая",
  code: "a1b2c3",
  stars: "⭐⭐⭐",
  excerpt: "...",
  date: "18.12.2026",
  pct: "84 %",
  rating: 5,
  regulator: "ЦБ",
  total: 5,
  resolved: 3,
  dir: "↑",
  earned: 2,
  days: 3,
  min: 20,
  bank: "TBC Bank",
  own: "12 %",
  market: "9 %",
  place: 3,
  banks: 14,
  period: "01.11.2026 — 20.12.2026",
  value: "12 %",
  questions: 4,
  rival: "9 %",
  version: "2.46.1",
  weeks: 8,
  theme: "выпуск карты",
  silent: 9,
  email: "tbc-bank@cabinet.fikr.uz",
  telegram: "@aziz",
  // Таймер в уведомлении сотруднику и состояние /notify.
  waiting: "2 ч 15 мин",
  state: "включены",
  when: "вчера",
  who: "Азиз",
  minutes: 15,
  hours: 24,
  role: "agent",
  system: "Humo",
  // Срез рынка (/media).
  companies: "kun-uz",
  segment: "Розница",
  shown: 3,
  all: 24,
  delta: "+8",
  answered: 37,
  negatives: 64,
  // Обзор кабинета.
  burning: 2,
  checked: 12,
  formal: 3,
  promised: 5,
  overdue: 1,
  meToo: 7,
  from: "01.11",
  to: "30.11",
  progress: "62 %",
  // Настройки кабинета: логин компании.
  login: "tbc-bank@cabinet.fikr.uz",
  // Пульс рынка.
  ours: 42,
  cases: 3,
  // Обзор кабинета на отзывах из сторов.
  negative: "18 %",
  pp: 4,
  share: "12 %",
  voice: "9 %",
  issuer: "TBC Bank",
  open: 2,
  // Мини-апп: размер сжатого скриншота.
  size: "340 KB",
};

describe("bot dictionaries", () => {
  it("uz and ru have the same keys", () => {
    expect(leafPaths(uz as Tree).sort()).toEqual(leafPaths(ru as Tree).sort());
  });

  it.each([
    ["uz", uz],
    ["ru", ru],
  ] as const)("every %s message formats without ICU errors", (locale, messages) => {
    const errors: string[] = [];
    const t = createTranslator({
      locale,
      messages,
      timeZone: "Asia/Tashkent",
      onError: (e) => errors.push(e.message),
    });
    for (const path of leafPaths(messages as Tree)) {
      // @ts-expect-error — динамический ключ в тесте
      const out: string = t(path, VALUES);
      expect(out, path).not.toContain("{");
    }
    expect(errors).toEqual([]);
  });

  it("keeps Uzbek apostrophes literal", () => {
    expect(botT("uz")("card.amount", { amount: "500" })).toBe("💰 500 so'm");
  });

  it("uses Russian plurals", () => {
    const t = botT("ru");
    expect(t("now.item", { company: "Click", count: 1 })).toBe("Click: 1 отзыв");
    expect(t("now.item", { company: "Click", count: 3 })).toBe("Click: 3 отзыва");
    expect(t("now.item", { company: "Click", count: 11 })).toBe("Click: 11 отзывов");
  });
});

describe("formatDuration", () => {
  const ru = botT("ru");
  const MIN = 60_000;

  it("formats the two most significant units", () => {
    expect(formatDuration(ru, 30_000)).toBe("меньше минуты");
    expect(formatDuration(ru, 15 * MIN)).toBe("15 мин");
    expect(formatDuration(ru, 135 * MIN)).toBe("2 ч 15 мин");
    expect(formatDuration(ru, (3 * 1440 + 4 * 60 + 5) * MIN)).toBe("3 д 4 ч");
    expect(formatDuration(botT("uz"), 2 * 1440 * MIN)).toBe("2 kun");
  });
});
