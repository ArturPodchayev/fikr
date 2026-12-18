import { describe, expect, it } from "vitest";
import { signInitData, verifyInitData } from "./telegram-webapp";

const TOKEN = "123456:ABC-test-token";
const NOW = 1_800_000_000;

function initData(fields: Record<string, string>, token = TOKEN) {
  const params = new URLSearchParams(fields);
  params.set("hash", signInitData(fields, token));
  return params.toString();
}

const fields = {
  query_id: "AAH",
  user: JSON.stringify({ id: 987654321, first_name: "Artur", username: "artur", language_code: "ru" }),
  auth_date: String(NOW - 60),
};

describe("verifyInitData", () => {
  it("accepts data signed with the bot token", () => {
    expect(verifyInitData(initData(fields), TOKEN, NOW)).toEqual({
      user: { id: 987654321, first_name: "Artur", username: "artur", language_code: "ru" },
      authDate: NOW - 60,
    });
  });

  it("rejects another bot's token, tampered user and stale data", () => {
    expect(verifyInitData(initData(fields, "999:other"), TOKEN, NOW)).toBeNull();
    const tampered = new URLSearchParams(initData(fields));
    tampered.set("user", JSON.stringify({ id: 1, first_name: "Evil" }));
    expect(verifyInitData(tampered.toString(), TOKEN, NOW)).toBeNull();
    expect(verifyInitData(initData({ ...fields, auth_date: String(NOW - 2 * 86400) }), TOKEN, NOW)).toBeNull();
    expect(verifyInitData("user=x", TOKEN, NOW)).toBeNull();
  });
});
