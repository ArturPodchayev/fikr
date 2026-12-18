import { describe, expect, it } from "vitest";
import { generatePassword, hashPassword, verifyPassword } from "./password";

describe("password hashing", () => {
  it("verifies the right password and rejects others", async () => {
    const hash = await hashPassword("s3cret-pass");
    expect(hash.startsWith("scrypt$")).toBe(true);
    await expect(verifyPassword("s3cret-pass", hash)).resolves.toBe(true);
    await expect(verifyPassword("wrong", hash)).resolves.toBe(false);
    await expect(verifyPassword("s3cret-pass", "garbage")).resolves.toBe(false);
  });

  it("generates distinct passwords", () => {
    expect(generatePassword()).not.toBe(generatePassword());
  });
});
