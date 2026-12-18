import { describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ after: () => undefined }));
vi.mock("./errors", () => ({ replyWithRetry: vi.fn() }));
vi.mock("./session-storage", () => ({ PostgresSessionStorage: class {} }));

const { keepLanguageChoice } = await import("./background");

describe("background session write", () => {
  it("keeps /lang chosen while the job ran", () => {
    const ours = { step: "confirm" as const, lang: "uz" as const };
    const stored = { step: "idle" as const, lang: "ru" as const, langManual: true };
    expect(keepLanguageChoice(ours, stored)).toEqual({ step: "confirm", lang: "ru", langManual: true });
  });

  it("leaves the session alone otherwise", () => {
    const ours = { step: "confirm" as const, lang: "uz" as const };
    expect(keepLanguageChoice(ours, { step: "idle", lang: "ru" })).toBe(ours);
    expect(keepLanguageChoice(ours, undefined)).toBe(ours);
    const manual = { ...ours, langManual: true };
    expect(keepLanguageChoice(manual, { step: "idle", lang: "ru", langManual: true })).toBe(manual);
  });
});
