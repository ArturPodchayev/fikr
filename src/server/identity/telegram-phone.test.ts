import { describe, expect, it } from "vitest";
import { normalizePhone, telegramPhoneProvider } from "./telegram-phone";
import { IdentityError } from "./types";

describe("telegramPhoneProvider", () => {
  it("accepts the sender's own contact and normalizes the phone", async () => {
    const id = await telegramPhoneProvider.verify({
      fromId: 42,
      contact: { user_id: 42, phone_number: "998901234567" },
    });
    expect(id).toMatchObject({ provider: "telegram_phone", subject: "+998901234567" });
  });

  it("rejects someone else's contact", async () => {
    await expect(
      telegramPhoneProvider.verify({
        fromId: 42,
        contact: { user_id: 7, phone_number: "+998901234567" },
      }),
    ).rejects.toMatchObject({ code: "contact_not_own" });
  });

  it("rejects a contact without user_id (typed manually)", async () => {
    await expect(
      telegramPhoneProvider.verify({
        fromId: 42,
        contact: { phone_number: "+998901234567" },
      }),
    ).rejects.toBeInstanceOf(IdentityError);
  });
});

describe("normalizePhone", () => {
  it.each([
    ["+998 90 123-45-67", "+998901234567"],
    ["901234567", "+998901234567"],
    ["+7 916 123 45 67", "+79161234567"],
    ["123", null],
  ])("%s → %s", (input, expected) => {
    expect(normalizePhone(input)).toBe(expected);
  });
});
