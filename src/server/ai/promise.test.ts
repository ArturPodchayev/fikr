import { describe, expect, it } from "vitest";
import { keptShare, promiseState } from "./promise";

describe("promiseState", () => {
  const today = "2026-12-19";
  it("no promise — no state", () => {
    expect(promiseState(null, null, today)).toBeNull();
  });
  it("pending until the promised day ends, then overdue", () => {
    expect(promiseState("2026-12-24", null, today)).toBe("pending");
    expect(promiseState("2026-12-19", null, today)).toBe("pending");
    expect(promiseState("2026-12-18", null, today)).toBe("overdue");
  });
  it("the author's answer wins over the date", () => {
    expect(promiseState("2026-12-18", true, today)).toBe("kept");
    expect(promiseState("2026-12-24", false, today)).toBe("broken");
  });
});

describe("keptShare", () => {
  it("counts only answered promises", () => {
    expect(keptShare(0, 0)).toBeNull();
    expect(keptShare(3, 1)).toBe(0.75);
  });
});
