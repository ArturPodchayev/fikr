import { describe, expect, it } from "vitest";
import { memberLabel } from "./auth";

describe("memberLabel", () => {
  it("подписывает именем, иначе почтой, иначе Telegram", () => {
    expect(memberLabel({ name: "Дилшод", email: "d@bank.uz", telegramUserId: 7 })).toBe("Дилшод");
    expect(memberLabel({ name: null, email: "d@bank.uz", telegramUserId: null })).toBe("d@bank.uz");
    expect(memberLabel({ name: null, email: null, telegramUserId: 7 })).toBe("Telegram #7");
    expect(memberLabel({ name: null, email: null, telegramUserId: null })).toBe("—");
  });
});
