import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  ABLE_DUPLICATE_CODE,
  ableAttemptView,
  ableHash,
  ableSubjectHash,
  isAbleAttemptExpired,
  isValidBirthDate,
  isValidPinfl,
  ableRequestHeaders,
  ABLE_PROXY_HEADER,
  mapAbleError,
  verifyAbleHash,
} from "./able-id";
import { decideAbleOutcome, validateAbleWebhook, type AbleWebhookEvent } from "./able-webhook";
import type { AbleConfig } from "./able-id";

const sha1 = (s: string) => createHash("sha1").update(s).digest("hex");

describe("ableHash", () => {
  it("is SHA1(SHA1(projectId+secret).upper + attemptId).upper", () => {
    const expected = sha1(sha1("projsec").toUpperCase() + "attempt-1").toUpperCase();
    expect(ableHash("proj", "sec", "attempt-1")).toBe(expected);
    expect(ableHash("proj", "sec", "attempt-1")).toMatch(/^[0-9A-F]{40}$/);
  });

  it("verifyAbleHash accepts the right hash and rejects a wrong or short one", () => {
    const good = ableHash("p", "s", "a");
    expect(verifyAbleHash("p", "s", "a", good)).toBe(true);
    expect(verifyAbleHash("p", "s", "a", good.replace(/^./, "0"))).toBe(false);
    expect(verifyAbleHash("p", "s", "a", "ABC")).toBe(false);
    expect(verifyAbleHash("p", "s", "other", good)).toBe(false);
  });

  it("subject hash is an HMAC: stable, keyed, not the pinfl", () => {
    const h = ableSubjectHash("12345678901234", "secret-key");
    expect(h).toHaveLength(64);
    expect(h).toBe(ableSubjectHash("12345678901234", "secret-key"));
    expect(h).not.toBe(ableSubjectHash("12345678901234", "other-key"));
    expect(h).not.toContain("1234567890");
  });
});

describe("input validation", () => {
  it("pinfl is exactly 14 digits", () => {
    expect(isValidPinfl("12345678901234")).toBe(true);
    expect(isValidPinfl("1234567890123")).toBe(false);
    expect(isValidPinfl("1234567890123a")).toBe(false);
  });

  it("birth date is a real DD.MM.YYYY in the past", () => {
    expect(isValidBirthDate("01.01.1990")).toBe(true);
    expect(isValidBirthDate("31.02.1990")).toBe(false);
    expect(isValidBirthDate("1990-01-01")).toBe(false);
    expect(isValidBirthDate("01.01.2099")).toBe(false);
    // Та же планка, что в форме: младше 14 лет не пускаем.
    expect(isValidBirthDate("01.01.2020")).toBe(false);
  });
});

describe("mapAbleError", () => {
  it("maps known codes and falls back to unavailable", () => {
    expect(mapAbleError(10103)).toBe("invalid_pinfl");
    expect(mapAbleError(10105)).toBe("mismatch");
    expect(mapAbleError(20005)).toBe("not_found");
    expect(mapAbleError(20423)).toBe("oneid_blocked");
    expect(mapAbleError(ABLE_DUPLICATE_CODE)).toBe("duplicate");
    expect(mapAbleError(10500)).toBe("unavailable");
  });
});

describe("attempt expiry (no cron: computed at read time)", () => {
  const created = new Date("2026-12-19T10:00:00Z");

  it("pending turns expired after 10 minutes", () => {
    expect(isAbleAttemptExpired(created, new Date("2026-12-19T10:09:59Z"))).toBe(false);
    expect(isAbleAttemptExpired(created, new Date("2026-12-19T10:10:01Z"))).toBe(true);
    const pending = { status: "pending" as const, createdAt: created, errorCode: null };
    expect(ableAttemptView(pending, new Date("2026-12-19T10:05:00Z")).status).toBe("pending");
    expect(ableAttemptView(pending, new Date("2026-12-19T10:11:00Z"))).toEqual({
      status: "expired",
      error: "expired",
    });
  });

  it("failed attempt exposes a mapped error", () => {
    const failed = { status: "failed" as const, createdAt: created, errorCode: 10105 };
    expect(ableAttemptView(failed, new Date())).toEqual({ status: "failed", error: "mismatch" });
  });
});

const config: AbleConfig = {
  baseUrl: "https://ableid-dev-back.theable.tech",
  projectId: "proj",
  secret: "sec",
  appUrl: "https://fikr-mu.vercel.app",
  env: "dev",
  proxyToken: null,
};

describe("ableRequestHeaders", () => {
  it("sends only content-type without a proxy", () => {
    expect(ableRequestHeaders(config)).toEqual({ "content-type": "application/json" });
  });

  it("adds the proxy token header when configured", () => {
    expect(ableRequestHeaders({ ...config, proxyToken: "tok" })).toEqual({
      "content-type": "application/json",
      [ABLE_PROXY_HEADER]: "tok",
    });
  });
});

const webhookBody = (over: Partial<Record<string, unknown>> = {}) => ({
  statusCode: 200,
  type: "SUCCESS",
  data: {
    attemptId: "att-1",
    transactionId: "tx-1",
    hash: ableHash("proj", "sec", "att-1"),
    redirect: "https://example.com/done",
    ...((over.data as object) ?? {}),
  },
  ...over,
});

describe("validateAbleWebhook", () => {
  it("accepts a success payload with a valid hash", () => {
    const v = validateAbleWebhook(webhookBody(), config);
    expect(v).toEqual({
      ok: true,
      event: { passed: true, statusCode: 200, attemptId: "att-1", transactionId: "tx-1" },
    });
  });

  it("accepts a failure payload (FACE_NOT_VALID) as passed=false", () => {
    const v = validateAbleWebhook(webhookBody({ statusCode: 10203, type: "FACE_NOT_VALID" }), config);
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.event).toMatchObject({ passed: false, statusCode: 10203 });
  });

  it("rejects a wrong hash with 401 and a malformed body with 400", () => {
    const bad = webhookBody();
    bad.data.hash = ableHash("proj", "sec", "someone-else");
    expect(validateAbleWebhook(bad, config)).toEqual({ ok: false, status: 401 });
    expect(validateAbleWebhook({ nope: 1 }, config)).toEqual({ ok: false, status: 400 });
  });
});

describe("decideAbleOutcome", () => {
  const event: AbleWebhookEvent = {
    passed: true,
    statusCode: 200,
    attemptId: "att-1",
    transactionId: "tx-1",
  };
  const attempt = { status: "pending" as const, userId: "u1", attemptId: "att-1" };

  it("passes a pending attempt for a fresh subject", () => {
    expect(decideAbleOutcome(attempt, event, null)).toBe("pass");
    expect(decideAbleOutcome(attempt, event, "u1")).toBe("pass");
  });

  it("is idempotent: a repeated webhook for a finished attempt is ignored", () => {
    expect(decideAbleOutcome({ ...attempt, status: "passed" }, event, null)).toBe("ignore");
    expect(decideAbleOutcome({ ...attempt, status: "failed" }, event, null)).toBe("ignore");
  });

  it("never rebinds a subject that belongs to another user", () => {
    expect(decideAbleOutcome(attempt, event, "someone-else")).toBe("duplicate");
  });

  it("fails on a failure event and ignores a mismatched attemptId", () => {
    expect(decideAbleOutcome(attempt, { ...event, passed: false, statusCode: 10203 }, null)).toBe("fail");
    expect(decideAbleOutcome({ ...attempt, attemptId: "other" }, event, null)).toBe("ignore");
  });
});
