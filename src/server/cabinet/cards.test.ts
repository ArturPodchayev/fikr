import { describe, expect, it } from "vitest";
import { cardSystemOf } from "./cards";

describe("cardSystemOf", () => {
  it("узнаёт платёжные системы по слагу компании", () => {
    expect(cardSystemOf("humo")).toBe("humo");
    expect(cardSystemOf("visa")).toBe("visa");
    expect(cardSystemOf("uzcard")).toBe("uzcard");
  });

  it("банк и сервис остаются с обычным дашбордом", () => {
    for (const slug of ["tbc-bank", "click", "payme", "kun-uz", "", "HUMO"]) {
      expect(cardSystemOf(slug)).toBeNull();
    }
  });
});
