import { describe, expect, it } from "vitest";
import { karmaForFirstResponse, karmaForRating } from "./karma";

describe("karma", () => {
  it("rewards good ratings and penalizes bad ones symmetrically", () => {
    expect([1, 2, 3, 4, 5].map(karmaForRating)).toEqual([-4, -2, 0, 2, 4]);
  });

  it("rewards a first response within 24 hours", () => {
    const created = new Date("2026-12-18T10:00:00Z");
    expect(karmaForFirstResponse(created, new Date("2026-12-18T20:00:00Z"))).toBe(3);
    expect(karmaForFirstResponse(created, new Date("2026-12-20T10:00:00Z"))).toBe(0);
  });
});
