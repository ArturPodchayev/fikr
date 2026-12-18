import { describe, expect, it, vi } from "vitest";

const promises = vi.hoisted(() => ({
  listDuePromises: vi.fn(async () => [
    { messageId: "m1", complaintId: "c1", number: 12, companyName: "Hamkorbank", promisedUntil: "2026-12-18" },
  ]),
  answerPromise: vi.fn(async (): Promise<unknown> => ({ ok: true, companyName: "Hamkorbank", number: 12 })),
}));
vi.mock("@/server/complaints/promises", () => promises);
vi.mock("@/server/complaints/queries", () => ({ listUserComplaints: vi.fn(), takeOverdueForAppeal: vi.fn(async () => []) }));
vi.mock("@/server/analytics", () => ({ track: vi.fn(async () => undefined) }));
vi.mock("./intake", () => ({ requireUser: async () => true }));

const { askDuePromises, onPromiseAnswer } = await import("./my");

function makeCtx(session: Record<string, unknown>) {
  const texts: string[] = [];
  const ctx = {
    user: { id: "u1", verifiedAt: new Date() },
    lang: "ru",
    t: (key: string) => key,
    session,
    answerCallbackQuery: vi.fn(async () => true),
    editMessageReplyMarkup: vi.fn(async () => true),
    reply: vi.fn(async (text: string) => {
      texts.push(text);
      return {};
    }),
  };
  return { ctx, texts };
}

describe("«Выполнили?»", () => {
  it("asks once on a random contact, again in «My complaints»", async () => {
    const session: Record<string, unknown> = {};
    const { ctx, texts } = makeCtx(session);
    await askDuePromises(ctx as never);
    await askDuePromises(ctx as never);
    expect(texts).toEqual(["promise.ask"]);
    await askDuePromises(ctx as never, true);
    expect(texts).toEqual(["promise.ask", "promise.ask"]);
  });

  it("records the author's answer; others are refused by the service", async () => {
    const { ctx, texts } = makeCtx({});
    await onPromiseAnswer(ctx as never, "m1", false);
    expect(promises.answerPromise).toHaveBeenCalledWith({ userId: "u1", messageId: "m1", kept: false, source: "bot" });
    expect(texts.at(-1)).toBe("promise.thanksBroken");

    promises.answerPromise.mockResolvedValueOnce({ ok: false, reason: "not_author" });
    await onPromiseAnswer(ctx as never, "m1", true);
    expect(texts.at(-1)).toBe("promise.notAllowed");
  });
});
