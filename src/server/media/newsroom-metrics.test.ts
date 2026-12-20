import { describe, expect, it } from "vitest";
import { newsroomWeeks, silentNow } from "./newsroom-metrics";

describe("newsroomWeeks", () => {
  it("считает сегмент против всего рынка и кончается последней неделей сегмента", () => {
    const points = newsroomWeeks(
      [
        { segment: "retail", week: "2026-12-07", reviews: 100, negatives: 40 },
        { segment: "business", week: "2026-12-07", reviews: 100, negatives: 20 },
        { segment: "retail", week: "2026-12-14", reviews: 50, negatives: 10 },
        { segment: "business", week: "2026-12-14", reviews: 50, negatives: 10 },
        // Неделя бизнеса позже розницы: в график розницы не идёт.
        { segment: "business", week: "2026-12-21", reviews: 50, negatives: 10 },
      ],
      "retail",
      3,
    );
    expect(points).toEqual([
      { from: "2026-12-07", to: "2026-12-13", own: 0.4, market: 0.3 },
      { from: "2026-12-14", to: "2026-12-20", own: 0.2, market: 0.2 },
    ]);
  });

  it("малая неделя — пустая точка, а не скачок", () => {
    const points = newsroomWeeks([{ segment: "telecom", week: "2026-12-14", reviews: 4, negatives: 4 }], "telecom", 2);
    expect(points).toEqual([]);
  });

  it("нет данных сегмента — пусто", () => {
    expect(newsroomWeeks([], "retail")).toEqual([]);
  });
});

describe("silentNow", () => {
  it("дольше всех ждущие сверху, без открытых — нет", () => {
    const list = silentNow([
      { name: "A", slug: "a", open: 1, oldestOpenAt: "2026-12-19T10:00:00Z" },
      { name: "B", slug: "b", open: 3, oldestOpenAt: "2026-12-18T10:00:00Z" },
      { name: "C", slug: "c", open: 0, oldestOpenAt: null },
    ]);
    expect(list.map((b) => b.slug)).toEqual(["b", "a"]);
  });
});
