import { describe, expect, it } from "vitest";
import { isTelegramInApp } from "./telegram-webview";

const IPHONE_TELEGRAM =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Telegram-iPhone/11.2";
const SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";

describe("встроенный браузер Telegram", () => {
  it("ловится по user-agent", () => {
    expect(isTelegramInApp({ userAgent: IPHONE_TELEGRAM })).toBe(true);
    expect(isTelegramInApp({ userAgent: "Mozilla/5.0 (Linux; Android 14) TelegramAndroid/11.2" })).toBe(true);
  });

  it("ловится по мосту вебвью и по параметрам Mini App", () => {
    expect(isTelegramInApp({ userAgent: SAFARI, hasWebviewProxy: true })).toBe(true);
    expect(isTelegramInApp({ userAgent: SAFARI, search: "?tgWebAppData=user%3D1&tgWebAppVersion=7.0" })).toBe(true);
  });

  it("обычный браузер — не Telegram", () => {
    expect(isTelegramInApp({ userAgent: SAFARI })).toBe(false);
    expect(isTelegramInApp({ userAgent: SAFARI, search: "?utm_source=telegram" })).toBe(false);
    expect(isTelegramInApp({})).toBe(false);
  });
});
