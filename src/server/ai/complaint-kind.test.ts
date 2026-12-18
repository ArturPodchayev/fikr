import { describe, expect, it } from "vitest";
import { decideKind, draftKind, type ComplaintFeatures } from "./complaint-kind";

const full: ComplaintFeatures = { hasCompany: true, hasEvent: true, hasWhen: true, hasAsk: true, personal: true };

describe("decideKind", () => {
  it("case: company + event + (when or ask)", () => {
    expect(decideKind(full)).toEqual({ kind: "case" });
    expect(decideKind({ ...full, hasWhen: false })).toEqual({ kind: "case" });
    expect(decideKind({ ...full, hasAsk: false })).toEqual({ kind: "case" });
  });

  it("signal: company + event, but a general outage, not a personal case", () => {
    expect(decideKind({ ...full, personal: false, hasWhen: false, hasAsk: false })).toEqual({ kind: "signal" });
    expect(decideKind({ ...full, personal: false })).toEqual({ kind: "signal" });
  });

  it("otherwise asks exactly for the missing part", () => {
    expect(decideKind({ ...full, hasCompany: false })).toEqual({ missing: "company" });
    expect(decideKind({ ...full, hasEvent: false })).toEqual({ missing: "event" });
    expect(decideKind({ ...full, hasWhen: false, hasAsk: false })).toEqual({ missing: "when_or_ask" });
    // Оценка без события — даже если звучит как «всё не работает».
    expect(decideKind({ ...full, hasEvent: false, personal: false })).toEqual({ missing: "event" });
  });

  it("no LLM answer → case, as before", () => {
    expect(decideKind(null)).toEqual({ kind: "case" });
    expect(decideKind(undefined)).toEqual({ kind: "case" });
  });
});

describe("draftKind", () => {
  it("publishes a still-incomplete draft as a case after the one question", () => {
    expect(draftKind({ ...full, hasWhen: false, hasAsk: false })).toBe("case");
    expect(draftKind({ ...full, hasEvent: false })).toBe("case");
    expect(draftKind(null)).toBe("case");
  });

  it("company is chosen in the bot, so a missing company does not block a signal", () => {
    expect(draftKind({ ...full, hasCompany: false, personal: false })).toBe("signal");
  });
});
