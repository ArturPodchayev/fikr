import { describe, expect, it } from "vitest";
import { trustLevelFor } from "./trust";

describe("trustLevelFor", () => {
  it("telegram without a confirmed Uzbek number", () => {
    expect(trustLevelFor([])).toBe("telegram");
    expect(trustLevelFor([{ provider: "telegram_phone", subject: "+79161234567" }])).toBe("telegram");
  });

  it("phone for +998 confirmed by the bot contact or Telegram OIDC", () => {
    expect(trustLevelFor([{ provider: "telegram_phone", subject: "+998901234567" }])).toBe("phone");
    expect(trustLevelFor([{ provider: "telegram_oidc", subject: "+998901234567" }])).toBe("phone");
  });

  it("able_id beats phone", () => {
    const records = [
      { provider: "telegram_phone", subject: "+998901234567" },
      { provider: "able_id", subject: "hmac-hash" },
    ];
    expect(trustLevelFor(records)).toBe("able");
  });

  it("unknown legacy providers do not raise the level", () => {
    expect(trustLevelFor([{ provider: "myid", subject: "demo:u1", payload: { mode: "demo" } }])).toBe("telegram");
  });
});
