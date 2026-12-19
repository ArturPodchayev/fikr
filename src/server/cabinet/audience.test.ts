import { describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";

/**
 * Срез кабинета по сегменту клиента. Проверяем не числа (базы в тестах нет),
 * а то, что условие сегмента действительно попадает в каждый запрос: иначе
 * вкладка «юрлица» молча показывала бы розничные дела.
 */

const dialect = new PgDialect();
const render = (q: SQL | undefined) => (q ? dialect.sqlToQuery(q).sql : "");

/** Запросы dashboard идут через getDb().execute(sql`…`). */
const executed: string[] = [];
/** where-условия запросов, собранных билдером (очередь, аналитика). */
const wheres: string[] = [];

/** Цепочка билдера drizzle: любой метод возвращает себя, await отдаёт rows. */
function builder(rows: unknown[]) {
  const target = {
    where(q: SQL | undefined) {
      wheres.push(render(q));
      return proxy;
    },
    then(resolve: (v: unknown[]) => unknown) {
      return Promise.resolve(rows).then(resolve);
    },
  } as Record<string, unknown>;
  const proxy: Record<string, unknown> = new Proxy(target, {
    get(t, key) {
      if (key in t) return t[key as string];
      return () => proxy;
    },
  });
  return proxy;
}

vi.mock("@/server/db", async () => {
  const actual = await vi.importActual<typeof import("@/server/db")>("@/server/db");
  return {
    ...actual,
    getDb: () => ({
      execute: async (q: SQL) => {
        executed.push(render(q));
        return { rows: [] };
      },
      select: () => builder([]),
      selectDistinct: () => builder([]),
    }),
  };
});

const { getCompanyDashboard } = await import("./dashboard");
const { getQueue } = await import("./queue");
const { getCabinetAnalytics } = await import("./analytics");

const member = { id: "m1", companyId: "co1", companyName: "TBC Bank", role: "agent" } as never;

function reset() {
  executed.length = 0;
  wheres.length = 0;
}

describe("дашборд компании", () => {
  it.each(["retail", "business"] as const)("фильтрует все агрегаты по сегменту %s", async (audience) => {
    reset();
    await getCompanyDashboard("co1", 1, new Date("2026-12-20T12:00:00Z"), audience);
    expect(executed.length).toBeGreaterThan(3);
    // Каждый запрос по complaints — только свой сегмент.
    for (const q of executed) {
      expect(q, q.slice(0, 80)).toContain(`audience = '${audience}'`);
    }
    // Место в отрасли считается по тому же срезу, иначе сравнение нечестное.
    const category = executed.find((q) => q.includes("from companies"));
    expect(category).toContain(`audience = '${audience}'`);
  });

  it("'all' не добавляет условия — кабинет видит весь поток", async () => {
    reset();
    await getCompanyDashboard("co1", 1, new Date("2026-12-20T12:00:00Z"));
    expect(executed.length).toBeGreaterThan(3);
    expect(executed.join("\n")).not.toContain("audience =");
  });
});

describe("очередь", () => {
  it.each(["retail", "business"] as const)("не выпускает чужой сегмент в срез %s", async (audience) => {
    reset();
    await getQueue("co1", { page: 1, audience });
    expect(wheres.length).toBeGreaterThan(2);
    // И страница, и горящие блоки сверху, и счётчик — по одному срезу.
    for (const w of wheres) expect(w).toContain(`"audience" =`);
  });

  it("без параметра очередь остаётся полной", async () => {
    reset();
    await getQueue("co1", { page: 1 });
    expect(wheres.length).toBeGreaterThan(2);
    expect(wheres.join("\n")).not.toContain(`"audience" =`);
  });
});

describe("аналитика кабинета", () => {
  it("считает KPI и темы по выбранному сегменту", async () => {
    reset();
    await getCabinetAnalytics(member, new Date("2026-12-20T12:00:00Z"), "business");
    const withAudience = wheres.filter((w) => w.includes(`"audience" =`));
    // Недели, свои KPI и топ тем. Срез рынка идёт через ту же kpis(),
    // поэтому отдельного запроса в заглушке нет — компания не нашлась.
    expect(withAudience.length).toBeGreaterThanOrEqual(3);
  });

  it("по умолчанию — весь поток", async () => {
    reset();
    await getCabinetAnalytics(member, new Date("2026-12-20T12:00:00Z"));
    expect(wheres.join("\n")).not.toContain(`"audience" =`);
  });
});
