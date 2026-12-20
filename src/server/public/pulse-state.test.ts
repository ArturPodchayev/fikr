import { describe, expect, it } from "vitest";
import { pulseState, SILENT_AFTER_MS } from "./pulse-state";

const now = Date.parse("2026-12-20T10:00:00Z");
const ago = (ms: number) => new Date(now - ms).toISOString();

describe("pulseState", () => {
  it("is quiet without cases", () => {
    expect(pulseState({ cases: 0, open: 0, oldestOpenAt: null }, now)).toBe("quiet");
  });
  it("waits while the oldest open case is younger than a day", () => {
    expect(pulseState({ cases: 2, open: 1, oldestOpenAt: ago(60_000) }, now)).toBe("waiting");
  });
  it("goes silent after a day without an answer", () => {
    expect(pulseState({ cases: 2, open: 1, oldestOpenAt: ago(SILENT_AFTER_MS) }, now)).toBe("silent");
  });
  it("turns answered once nothing is open", () => {
    expect(pulseState({ cases: 3, open: 0, oldestOpenAt: null }, now)).toBe("answered");
  });
});
