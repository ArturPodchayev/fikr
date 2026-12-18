import { describe, expect, it } from "vitest";
import { signBindToken, signSession, verifyBindToken, verifySession } from "./tokens";

const SECRET = "test-secret-test-secret-test-secret";
const MEMBER = "0b6f3c1e-8a2d-4f5b-9c7e-1d2a3b4c5d6e";
const NOW = 1_800_000_000;

describe("session token", () => {
  it("round-trips a valid session", () => {
    const token = signSession({ memberId: MEMBER, expiresAt: NOW + 60 }, SECRET);
    expect(verifySession(token, SECRET, NOW)).toEqual({ memberId: MEMBER, expiresAt: NOW + 60 });
  });

  it("rejects expired sessions", () => {
    const token = signSession({ memberId: MEMBER, expiresAt: NOW }, SECRET);
    expect(verifySession(token, SECRET, NOW)).toBeNull();
  });

  it("rejects a wrong secret and tampered payload", () => {
    const token = signSession({ memberId: MEMBER, expiresAt: NOW + 60 }, SECRET);
    expect(verifySession(token, "other-secret", NOW)).toBeNull();

    const [, sig] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ m: "someone-else", e: NOW + 60 })).toString("base64url");
    expect(verifySession(`${forged}.${sig}`, SECRET, NOW)).toBeNull();
  });

  it("rejects malformed values", () => {
    for (const bad of [undefined, "", "abc", "a.b.c", "a.", ".b"]) {
      expect(verifySession(bad, SECRET, NOW)).toBeNull();
    }
  });

  it("does not accept a bind signature as a session", () => {
    const bind = signBindToken(MEMBER, SECRET);
    expect(verifySession(bind.replace("_", "."), SECRET, NOW)).toBeNull();
  });
});

describe("telegram bind token", () => {
  it("round-trips and fits Telegram start parameter limits", () => {
    const token = signBindToken(MEMBER, SECRET);
    const payload = `bind_${token}`;
    expect(payload.length).toBeLessThanOrEqual(64);
    expect(payload).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(verifyBindToken(token, SECRET)).toBe(MEMBER);
  });

  it("rejects wrong secret, swapped member and garbage", () => {
    const token = signBindToken(MEMBER, SECRET);
    expect(verifyBindToken(token, "other-secret")).toBeNull();

    const other = signBindToken("11111111-2222-3333-4444-555555555555", SECRET);
    // Подпись чужого member, приклеенная к нашему id.
    expect(verifyBindToken(`${token.slice(0, 32)}_${other.slice(33)}`, SECRET)).toBeNull();

    for (const bad of ["", "nounderscore", "zz_abc", `${token}x`]) {
      expect(verifyBindToken(bad, SECRET)).toBeNull();
    }
  });
});

describe("user session", () => {
  it("round-trips and is not interchangeable with the cabinet session", async () => {
    const { signUserSession, verifyUserSession, signPayload, verifyPayload } = await import("./tokens");
    const token = signUserSession("user-1", NOW + 60, SECRET);
    expect(verifyUserSession(token, SECRET, NOW)).toBe("user-1");
    expect(verifyUserSession(token, SECRET, NOW + 61)).toBeNull();
    expect(verifySession(token, SECRET, NOW)).toBeNull();
    const cabinet = signSession({ memberId: MEMBER, expiresAt: NOW + 60 }, SECRET);
    expect(verifyUserSession(cabinet, SECRET, NOW)).toBeNull();
    // Подпись одного назначения не подходит для другого.
    const state = signPayload("oidc", { s: "x" }, NOW + 60, SECRET);
    expect(verifyPayload("oidc", state, SECRET, NOW)).toMatchObject({ s: "x" });
    expect(verifyUserSession(state, SECRET, NOW)).toBeNull();
  });
});
