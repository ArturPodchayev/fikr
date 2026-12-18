import { describe, expect, it } from "vitest";
import {
  amountUzs,
  isBurning,
  isHighRisk,
  riskReasons,
  splitQueue,
  timerLevel,
  type PriorityInput,
} from "./priority";

const HOUR = 60 * 60_000;
const NOW = new Date("2026-12-18T12:00:00Z").getTime();

function make(overrides: Partial<PriorityInput> & { id?: string } = {}): PriorityInput & { id: string } {
  return {
    id: "x",
    status: "new",
    urgency: "normal",
    riskFlags: {},
    amount: null,
    createdAt: new Date(NOW - HOUR),
    firstResponseAt: null,
    ...overrides,
  };
}

describe("risk", () => {
  it("collects every reason", () => {
    const c = make({ urgency: "critical", riskFlags: { fraud: true, regulator: true, churn: true }, amount: "2500000.00" });
    expect(riskReasons(c)).toEqual(["urgency", "fraud", "regulator", "churn", "amount"]);
  });

  it("uses the larger of amount column and risk flags", () => {
    expect(amountUzs(make({ amount: "500000.00", riskFlags: { amountUzs: 1_200_000 } }))).toBe(1_200_000);
    expect(amountUzs(make({ amount: null, riskFlags: {} }))).toBeNull();
    expect(riskReasons(make({ amount: "999999.99" }))).toEqual([]);
    expect(riskReasons(make({ amount: 1_000_000 }))).toEqual(["amount"]);
  });

  it("treats only open complaints as high risk", () => {
    expect(isHighRisk(make({ urgency: "high" }))).toBe(true);
    expect(isHighRisk(make({ urgency: "high", status: "not_resolved" }))).toBe(true);
    expect(isHighRisk(make({ urgency: "high", status: "resolved" }))).toBe(false);
    expect(isHighRisk(make({ urgency: "high", status: "answered" }))).toBe(false);
    expect(isHighRisk(make())).toBe(false);
  });
});

describe("burning", () => {
  it("is an unanswered new or in-progress complaint", () => {
    expect(isBurning(make())).toBe(true);
    expect(isBurning(make({ status: "in_progress" }))).toBe(true);
    expect(isBurning(make({ firstResponseAt: new Date(NOW) }))).toBe(false);
    expect(isBurning(make({ status: "escalated" }))).toBe(false);
  });
});

describe("splitQueue", () => {
  it("orders burning oldest first and high risk by severity", () => {
    const items = [
      make({ id: "young", createdAt: new Date(NOW - HOUR) }),
      make({ id: "old", createdAt: new Date(NOW - 50 * HOUR) }),
      make({ id: "fraud-high", urgency: "high", riskFlags: { fraud: true }, firstResponseAt: new Date(NOW) }),
      make({ id: "critical", urgency: "critical", firstResponseAt: new Date(NOW), status: "in_progress" }),
      make({ id: "done", urgency: "critical", status: "resolved", firstResponseAt: new Date(NOW) }),
    ];
    const { burning, highRisk } = splitQueue(items);
    expect(burning.map((c) => c.id)).toEqual(["old", "young"]);
    expect(highRisk.map((c) => c.id)).toEqual(["fraud-high", "critical"]);
  });
});

describe("timerLevel", () => {
  it("escalates with waiting time", () => {
    expect(timerLevel(HOUR)).toBe("ok");
    expect(timerLevel(5 * HOUR)).toBe("warn");
    expect(timerLevel(30 * HOUR)).toBe("hot");
    expect(timerLevel(72 * HOUR)).toBe("critical");
  });
});
