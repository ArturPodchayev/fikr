import { describe, expect, it } from "vitest";
import { ableAutoRedirect, ableOutcome, ableResultLocale, ableReturnLinks } from "./able-result";

describe("ableResultLocale", () => {
  it("takes the language of the attempt", () => {
    expect(ableResultLocale("ru", "uz")).toBe("ru");
    expect(ableResultLocale("uz", "ru")).toBe("uz");
  });

  it("falls back to the cookie and then to uz", () => {
    expect(ableResultLocale(null, "ru")).toBe("ru");
    expect(ableResultLocale(undefined, undefined)).toBe("uz");
    expect(ableResultLocale("xx", null)).toBe("uz");
  });
});

describe("ableOutcome", () => {
  it("shows the check as passed", () => {
    expect(ableOutcome("passed", "done")).toBe("passed");
    expect(ableOutcome("passed", "error")).toBe("passed");
  });

  it("waits while the webhook is on its way", () => {
    expect(ableOutcome("pending", "done")).toBe("waiting");
    expect(ableOutcome("pending", "error")).toBe("waiting");
    expect(ableOutcome(null, "done")).toBe("waiting");
  });

  it("shows a failure on the error url and for a finished attempt", () => {
    expect(ableOutcome(null, "error")).toBe("failed");
    expect(ableOutcome("failed", "done")).toBe("failed");
    expect(ableOutcome("expired", "done")).toBe("failed");
  });
});

describe("ableReturnLinks", () => {
  it("points at the mini app profile and the site", () => {
    expect(ableReturnLinks({ bot: "fikrhaqbot", locale: "ru" })).toEqual({
      telegram: "https://t.me/fikrhaqbot?startapp=me",
      site: "/ru/me",
    });
  });

  it("keeps uz without a prefix and hides the bot button without a username", () => {
    expect(ableReturnLinks({ bot: null, locale: "uz" })).toEqual({ telegram: null, site: "/me" });
  });
});

describe("ableAutoRedirect", () => {
  it("returns a web attempt to the profile by itself", () => {
    expect(ableAutoRedirect("web", "passed")).toBe(true);
  });

  it("does not redirect from the mini app or on a failure", () => {
    expect(ableAutoRedirect("tma", "passed")).toBe(false);
    expect(ableAutoRedirect("web", "failed")).toBe(false);
    expect(ableAutoRedirect("web", "waiting")).toBe(false);
  });
});
