import { describe, expect, it } from "vitest";
import { heuristicWhenAsk } from "./clarify-answer";

const now = new Date("2026-12-19T09:00:00Z");

describe("heuristicWhenAsk", () => {
  it("a bare date is only the date", () => {
    expect(heuristicWhenAsk("вчера", now)).toEqual({ incidentDate: "2026-12-18", ask: null });
  });
  it("date and wish in one answer", () => {
    const r = heuristicWhenAsk("вчера, хочу чтобы вернули деньги на карту", now);
    expect(r.incidentDate).toBe("2026-12-18");
    expect(r.ask).toContain("вернули деньги");
  });
  it("only a wish", () => {
    expect(heuristicWhenAsk("pulimni qaytarishsin", now)).toEqual({ incidentDate: null, ask: "pulimni qaytarishsin" });
  });
});
