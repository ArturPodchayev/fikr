import { InlineKeyboard } from "grammy";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/public/complaints", () => ({ getPublicComplaint: vi.fn() }));
vi.mock("@/server/analytics", () => ({ track: vi.fn() }));

import { botT } from "../i18n";
import type { BotContext } from "../context";
import { shareButton } from "./share";

function ctxWith(inline: boolean): BotContext {
  return { me: { supports_inline_queries: inline }, lang: "ru", t: botT("ru") } as unknown as BotContext;
}

describe("shareButton", () => {
  it("uses switch_inline_query when inline mode is on", () => {
    const kb = shareButton(ctxWith(true), new InlineKeyboard(), { number: 5, company: "NBU" });
    const btn = kb.inline_keyboard[0]![0]!;
    expect(btn).toMatchObject({ switch_inline_query: "c5" });
  });

  it("falls back to a t.me/share link with text and complaint url", () => {
    const kb = shareButton(ctxWith(false), new InlineKeyboard(), { number: 5, company: "NBU" });
    const btn = kb.inline_keyboard[0]![0]! as { url: string };
    expect(btn.url).toContain("https://t.me/share/url?url=");
    expect(decodeURIComponent(btn.url)).toContain("/ru/c/5");
    expect(decodeURIComponent(btn.url)).toContain("NBU");
  });
});
