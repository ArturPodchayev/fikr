import { describe, expect, it } from "vitest";
import { missingForSubstantive, replyVerdict, validPromiseDate, type ReplyFeatures } from "./reply-check";

const none: ReplyFeatures = { onPoint: false, hasAction: false, hasDeadline: false, hasNextStep: false, asksForData: false };

describe("replyVerdict", () => {
  it("substantive: on point and an action or a deadline", () => {
    expect(replyVerdict({ ...none, onPoint: true, hasAction: true })).toBe("substantive");
    expect(replyVerdict({ ...none, onPoint: true, hasDeadline: true })).toBe("substantive");
    expect(replyVerdict({ ...none, onPoint: true, hasAction: true, asksForData: true })).toBe("substantive");
  });

  it("clarification: the company asks for data but promises nothing yet", () => {
    expect(replyVerdict({ ...none, asksForData: true })).toBe("clarification");
    expect(replyVerdict({ ...none, onPoint: true, asksForData: true, hasNextStep: true })).toBe("clarification");
  });

  it("formal: apologies and 'forwarded to the department'", () => {
    expect(replyVerdict(none)).toBe("formal");
    expect(replyVerdict({ ...none, onPoint: true })).toBe("formal");
    expect(replyVerdict({ ...none, hasAction: true, hasDeadline: true })).toBe("formal");
    expect(replyVerdict({ ...none, onPoint: true, hasNextStep: true })).toBe("formal");
  });

  it("names what is missing for a substantive reply", () => {
    expect(missingForSubstantive(none)).toEqual(["onPoint", "actionOrDeadline"]);
    expect(missingForSubstantive({ ...none, onPoint: true, hasDeadline: true })).toEqual([]);
  });
});

describe("validPromiseDate", () => {
  const now = new Date("2026-12-19T09:00:00Z");
  it("keeps real dates from today to a year ahead", () => {
    expect(validPromiseDate("2026-12-19", now)).toBe("2026-12-19");
    expect(validPromiseDate("2026-12-24", now)).toBe("2026-12-24");
    expect(validPromiseDate("2027-12-19", now)).toBe("2027-12-19");
  });
  it("drops past, far-future and impossible dates", () => {
    expect(validPromiseDate("2026-12-18", now)).toBeNull();
    expect(validPromiseDate("2028-01-01", now)).toBeNull();
    expect(validPromiseDate("2027-02-30", now)).toBeNull();
    expect(validPromiseDate(null, now)).toBeNull();
  });
});
