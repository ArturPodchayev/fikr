import { describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";

/**
 * Кому уходит уведомление о новом отзыве: сотрудник с блоком (default_audience)
 * получает только свой сегмент, сотрудник без блока — все отзывы компании.
 */

const dialect = new PgDialect();
const wheres: string[] = [];

function builder(rows: unknown[]) {
  const target = {
    where(q: SQL | undefined) {
      wheres.push(q ? dialect.sqlToQuery(q).sql : "");
      return proxy;
    },
    then(resolve: (v: unknown[]) => unknown) {
      return Promise.resolve(rows).then(resolve);
    },
  } as Record<string, unknown>;
  const proxy: Record<string, unknown> = new Proxy(target, {
    get: (t, key) => (key in t ? t[key as string] : () => proxy),
  });
  return proxy;
}

const members = [
  { id: "all", companyId: "co1", companyName: "TBC Bank", chatId: 1, lang: "ru", notifyOff: false, defaultAudience: null },
];

vi.mock("@/server/db", async () => {
  const actual = await vi.importActual<typeof import("@/server/db")>("@/server/db");
  return { ...actual, getDb: () => ({ select: () => builder(members), update: () => builder([]) }) };
});

const { staffRecipients } = await import("./staff-members");

describe("получатели уведомления о новом отзыве", () => {
  it.each(["retail", "business"] as const)("для отзыва %s берёт свой сегмент и тех, у кого блока нет", async (audience) => {
    wheres.length = 0;
    const got = await staffRecipients("co1", audience);
    const where = wheres.at(-1)!;
    // Блок совпадает с сегментом отзыва ИЛИ блока нет вовсе.
    expect(where).toContain(`"default_audience" is null`);
    expect(where).toContain(`"default_audience" =`);
    expect(where).toContain(`"notify_off" =`);
    expect(got.map((m) => m.defaultAudience)).toEqual([null]);
  });

  it("неразмеченный отзыв идёт только тем, у кого блока нет", async () => {
    wheres.length = 0;
    await staffRecipients("co1");
    const where = wheres.at(-1)!;
    expect(where).toContain(`"default_audience" is null`);
    expect(where).not.toContain(`"default_audience" =`);
  });

  it("«/notify off» убирает сотрудника из любого среза", async () => {
    wheres.length = 0;
    await staffRecipients("co1", "business");
    expect(wheres.at(-1)).toContain(`"notify_off" =`);
  });
});
