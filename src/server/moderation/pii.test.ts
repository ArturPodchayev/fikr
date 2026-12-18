import { describe, expect, it } from "vitest";
import { hasPii, maskPii } from "./pii";

describe("maskPii", () => {
  it("masks card numbers in different formats, keeping last 4 digits", () => {
    const r = maskPii(
      "Kartam 8600 1234 5678 9012 bloklandi, Humo 9860-1111-2222-3333 ham, visa 4111111111111111",
    );
    expect(r.text).toContain("**** **** **** 9012");
    expect(r.text).toContain("**** **** **** 3333");
    expect(r.text).toContain("**** **** **** 1111");
    expect(r.text).not.toMatch(/8600 1234/);
    expect(r.found.card).toBe(3);
  });

  it("masks Uzbek phone numbers", () => {
    const r = maskPii(
      "Звонил с +998 90 123 45 67, потом с 998931112233 и (97) 555-44-33, ещё 901234567",
    );
    expect(r.found.phone).toBe(4);
    expect(r.text).not.toMatch(/123 45 67/);
    expect(r.text).toContain("+998 ** *** ** 67");
    expect(r.text).toContain("+998 ** *** ** 33");
  });

  it("masks passport series and number in latin and cyrillic", () => {
    const r = maskPii("Pasport AA1234567, ID-karta AD 7654321, паспорт АВ1112223");
    expect(r.found.passport).toBe(3);
    expect(r.text).toContain("AA*******");
    expect(r.text).toContain("AD*******");
    expect(r.text).toContain("АВ*******");
  });

  it("masks PINFL (14 digits)", () => {
    const r = maskPii("JSHSHIR: 31234567890123");
    expect(r.found.pinfl).toBe(1);
    expect(r.text).toBe("JSHSHIR: **************");
  });

  it("does not touch amounts, dates and short numbers", () => {
    const text =
      "Списали 1 500 000 сум 12.12.2026, потом ещё 250000 so'm. Заявка №45871, филиал 12.";
    const r = maskPii(text);
    expect(r.text).toBe(text);
    expect(hasPii(r)).toBe(false);
  });
});
