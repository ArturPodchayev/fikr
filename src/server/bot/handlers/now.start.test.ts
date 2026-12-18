import { describe, expect, it, vi } from "vitest";

const incidents = vi.hoisted(() => ({
  addMeToo: vi.fn(async (): Promise<unknown> => ({ added: true, total: 4 })),
  listActiveIncidents: vi.fn(),
}));
vi.mock("@/server/incidents", () => incidents);
vi.mock("@/server/analytics", () => ({ track: vi.fn(async () => undefined) }));

const { meTooFromStart } = await import("./now");
const id = "3f2b8c1e-9a4d-4e6f-8b1a-2c3d4e5f6a7b";

function makeCtx(user: { id: string } | null) {
  const texts: string[] = [];
  const ctx = {
    from: { id: 77 },
    user,
    t: (k: string, v?: { count?: number }) => (v?.count ? `${k}:${v.count}` : k),
    reply: vi.fn(async (text: string) => texts.push(text)),
  };
  return { ctx, texts };
}

describe("«У меня тоже» from the signal page", () => {
  it("counts a vote, by account or by Telegram id before signup", async () => {
    const { ctx, texts } = makeCtx(null);
    expect(await meTooFromStart(ctx as never, `me2_${id}`)).toBe(true);
    expect(incidents.addMeToo).toHaveBeenCalledWith(expect.objectContaining({ incidentId: id, voterKey: "tg:77" }));
    expect(texts).toEqual(["now.meTooThanks:4"]);
  });

  it("ignores forged payloads", async () => {
    const { ctx } = makeCtx({ id: "u1" });
    incidents.addMeToo.mockClear();
    expect(await meTooFromStart(ctx as never, "me2_not-a-uuid")).toBe(false);
    expect(incidents.addMeToo).not.toHaveBeenCalled();
  });
});
