import { describe, expect, it, vi } from "vitest";

/**
 * Блок сотрудника меняет он сам или администратор компании. Чужой блок
 * рядовой сотрудник не трогает — проверка до обращения к базе.
 */

const update = vi.fn();
vi.mock("@/server/db", () => ({
  getDb: () => ({ update }),
  schema: { businessMembers: {} },
}));
vi.mock("@/server/analytics", () => ({ track: vi.fn() }));

const { setMemberAudience } = await import("./invites");

const agent = {
  id: "me",
  companyId: "c1",
  role: "agent" as const,
} as unknown as Parameters<typeof setMemberAudience>[0];

describe("setMemberAudience", () => {
  it("рядовой сотрудник не меняет блок коллеге", async () => {
    await expect(setMemberAudience(agent, "other", "retail")).resolves.toBe(false);
    expect(update).not.toHaveBeenCalled();
  });
});
