import { describe, expect, it } from "vitest";
import { complaintLimitHit, floodCheck, LIMITS, takeLlmBudget } from "./limits";

describe("complaint limits", () => {
  it("5 per hour and 15 per day", () => {
    expect(complaintLimitHit({ hour: 4, day: 4 })).toBeNull();
    expect(complaintLimitHit({ hour: 5, day: 5 })).toBe("hour");
    expect(complaintLimitHit({ hour: 0, day: 15 })).toBe("day");
  });
});

describe("LLM budget", () => {
  it("allows llmPerHour calls, then refuses until the hour passes", () => {
    const state: { llmCalls?: number[] } = {};
    const t0 = 1_000_000_000;
    for (let i = 0; i < LIMITS.llmPerHour; i++) expect(takeLlmBudget(state, t0 + i)).toBe(true);
    expect(takeLlmBudget(state, t0 + 100)).toBe(false);
    expect(takeLlmBudget(state, t0 + 60 * 60_000 + 100)).toBe(true);
  });

  it("has a daily cap too", () => {
    const now = 2_000_000_000;
    const state = { llmCalls: Array.from({ length: LIMITS.llmPerDay }, (_, i) => now - 2 * 60 * 60_000 - i * 60_000) };
    expect(takeLlmBudget(state, now)).toBe(false);
  });
});

describe("flood", () => {
  it("warns once, then drops until the window passes", () => {
    const state: { msgTimes?: number[]; floodWarnedAt?: number } = {};
    const t0 = 5_000_000;
    for (let i = 0; i < LIMITS.floodMessages; i++) expect(floodCheck(state, t0 + i)).toBe("ok");
    expect(floodCheck(state, t0 + 50)).toBe("warn");
    expect(floodCheck(state, t0 + 60)).toBe("drop");
    expect(floodCheck(state, t0 + LIMITS.floodWindowMs + 100)).toBe("ok");
  });
});
