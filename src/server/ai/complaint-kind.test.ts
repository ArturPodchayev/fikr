import { describe, expect, it } from "vitest";
import { decideKind, publishDecision, type ComplaintFeatures } from "./complaint-kind";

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

describe("publishDecision", () => {
  it("after the question, a missing when/ask still publishes as a case", () => {
    expect(publishDecision({ ...full, hasWhen: false, hasAsk: false }, true)).toEqual({ kind: "case" });
    expect(publishDecision(null, true)).toEqual({ kind: "case" });
  });

  it("never publishes without a company or an event", () => {
    expect(publishDecision({ ...full, hasEvent: false }, true)).toEqual({ refuse: "event" });
    expect(publishDecision({ ...full, hasCompany: false }, false)).toEqual({ refuse: "company" });
    expect(publishDecision({ ...full, hasCompany: false }, true)).toEqual({ kind: "case" });
  });

  it("never publishes insults, private persons or ads — even a complete case", () => {
    expect(publishDecision({ ...full, blocked: "insult" }, true)).toEqual({ refuse: "insult" });
    expect(publishDecision({ ...full, blocked: "private_person" }, true)).toEqual({ refuse: "private_person" });
    expect(publishDecision({ ...full, blocked: "ad" }, true)).toEqual({ refuse: "ad" });
  });

  it("an outage stays a signal", () => {
    expect(publishDecision({ ...full, personal: false }, true)).toEqual({ kind: "signal" });
  });
});
