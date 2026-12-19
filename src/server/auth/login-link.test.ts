import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/db", () => ({ getDb: () => { throw new Error("БД в этом тесте не нужна"); }, schema: {} }));

const { signLoginToken, verifyLoginToken, LOGIN_TOKEN_TTL_SECONDS } = await import("./login-link");

const SECRET = "test-secret-at-least-32-characters-long";
const NOW = new Date("2026-12-19T12:00:00Z");
const seconds = (d: Date) => Math.floor(d.getTime() / 1000);

describe("одноразовая ссылка входа из бота", () => {
  it("подписанный токен читается обратно", () => {
    const token = signLoginToken("u1", SECRET, NOW, "11111111-1111-4111-8111-111111111111");
    expect(verifyLoginToken(token, SECRET, seconds(NOW))).toEqual({
      userId: "u1",
      jti: "11111111-1111-4111-8111-111111111111",
    });
  });

  it("чужая подпись и подделанные данные не проходят", () => {
    const token = signLoginToken("u1", SECRET, NOW);
    expect(verifyLoginToken(token, "другой-секрет-длиной-в-32-символа!!", seconds(NOW))).toBeNull();
    const [data, sig] = token.split(".");
    const forged = `${Buffer.from(JSON.stringify({ u: "u2", j: "x", e: seconds(NOW) + 60 })).toString("base64url")}.${sig}`;
    expect(verifyLoginToken(forged, SECRET, seconds(NOW))).toBeNull();
    expect(verifyLoginToken(`${data}.${sig}.extra`, SECRET, seconds(NOW))).toBeNull();
  });

  it("через 10 минут истекает", () => {
    const token = signLoginToken("u1", SECRET, NOW);
    expect(verifyLoginToken(token, SECRET, seconds(NOW) + LOGIN_TOKEN_TTL_SECONDS - 1)).not.toBeNull();
    expect(verifyLoginToken(token, SECRET, seconds(NOW) + LOGIN_TOKEN_TTL_SECONDS)).toBeNull();
  });

  it("пустой токен — отказ", () => {
    expect(verifyLoginToken(undefined, SECRET, seconds(NOW))).toBeNull();
    expect(verifyLoginToken("", SECRET, seconds(NOW))).toBeNull();
    expect(verifyLoginToken("мусор", SECRET, seconds(NOW))).toBeNull();
  });

  it("каждый вызов даёт новый jti — ссылка одноразовая по таблице", () => {
    const a = verifyLoginToken(signLoginToken("u1", SECRET, NOW), SECRET, seconds(NOW))!;
    const b = verifyLoginToken(signLoginToken("u1", SECRET, NOW), SECRET, seconds(NOW))!;
    expect(a.jti).not.toBe(b.jti);
  });
});
