import { describe, expect, it } from "vitest";
import { trustLevelFor } from "./trust";

describe("trustLevelFor", () => {
  it("telegram without a confirmed Uzbek number", () => {
    expect(trustLevelFor([])).toEqual({ level: "telegram", demo: false });
    expect(trustLevelFor([{ provider: "telegram_phone", subject: "+79161234567" }])).toEqual({ level: "telegram", demo: false });
  });

  it("phone for +998 confirmed by the bot contact or Telegram OIDC", () => {
    expect(trustLevelFor([{ provider: "telegram_phone", subject: "+998901234567" }]).level).toBe("phone");
    expect(trustLevelFor([{ provider: "telegram_oidc", subject: "+998901234567" }]).level).toBe("phone");
  });

  it("myid beats phone and keeps the demo mark", () => {
    const phone = { provider: "telegram_phone", subject: "+998901234567" };
    expect(trustLevelFor([phone, { provider: "myid", subject: "x", payload: { mode: "demo" } }])).toEqual({ level: "myid", demo: true });
    expect(trustLevelFor([phone, { provider: "myid", subject: "x", payload: { mode: "live" } }])).toEqual({ level: "myid", demo: false });
  });
});
