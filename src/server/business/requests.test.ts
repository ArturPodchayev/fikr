import { describe, expect, it } from "vitest";
import { normalizeTelegram } from "./requests";

describe("normalizeTelegram", () => {
  it("принимает имя с @, без @ и ссылкой", () => {
    expect(normalizeTelegram("@dilshod_b")).toBe("@dilshod_b");
    expect(normalizeTelegram("dilshod_b")).toBe("@dilshod_b");
    expect(normalizeTelegram("https://t.me/dilshod_b")).toBe("@dilshod_b");
    expect(normalizeTelegram("  https://telegram.me/dilshod_b/  ")).toBe("@dilshod_b");
  });

  it("отвергает телефон, пробелы и слишком короткое имя", () => {
    for (const bad of ["+998901234567", "ab", "имя", "two words", "a".repeat(33), ""]) {
      expect(normalizeTelegram(bad), bad).toBeNull();
    }
  });
});
