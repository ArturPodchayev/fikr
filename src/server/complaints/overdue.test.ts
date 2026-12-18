import { describe, expect, it } from "vitest";
import { isSilentTooLong } from "./overdue";

const now = new Date("2026-12-20T12:00:00Z");
const base = { firstResponseAt: null, status: "new", hiddenAt: null };

describe("isSilentTooLong", () => {
  it("is true after 3 days without an answer", () => {
    expect(isSilentTooLong({ ...base, createdAt: new Date("2026-12-17T11:00:00Z") }, now)).toBe(true);
  });
  it("is false before 3 days", () => {
    expect(isSilentTooLong({ ...base, createdAt: new Date("2026-12-17T13:00:00Z") }, now)).toBe(false);
  });
  it("is false once the company answered or the complaint is closed", () => {
    const old = new Date("2026-12-01T00:00:00Z");
    expect(isSilentTooLong({ ...base, createdAt: old, firstResponseAt: old }, now)).toBe(false);
    expect(isSilentTooLong({ ...base, createdAt: old, status: "escalated" }, now)).toBe(false);
    expect(isSilentTooLong({ ...base, createdAt: old, hiddenAt: old }, now)).toBe(false);
  });
});
