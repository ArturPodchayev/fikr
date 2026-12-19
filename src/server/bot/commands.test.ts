import { describe, expect, it } from "vitest";
import { ALLOWED_UPDATES, botCommands, miniAppUrl, setupCommands, setupDescriptions } from "./commands";

describe("botCommands", () => {
  it("lists the same commands in uz and ru with non-empty descriptions", () => {
    for (const lang of ["uz", "ru"] as const) {
      const cmds = botCommands(lang);
      expect(cmds.map((c) => c.command)).toEqual(["new", "my", "now", "app", "login", "offer", "help", "lang"]);
      for (const c of cmds) expect(c.description.length).toBeGreaterThan(2);
    }
    expect(botCommands("ru")[0]!.description).not.toBe(botCommands("uz")[0]!.description);
  });

  it("menu button opens the Mini App on https only", async () => {
    expect(miniAppUrl("https://fikr-mu.vercel.app/")).toBe("https://fikr-mu.vercel.app/tma");
    expect(miniAppUrl("http://localhost:3000")).toBeNull();
    const calls: unknown[] = [];
    const api = {
      setMyCommands: async () => true,
      setMyDescription: async () => true,
      setMyShortDescription: async () => true,
      setChatMenuButton: async (args: unknown) => calls.push(args),
    };
    await setupCommands(api as never, "https://fikr-mu.vercel.app");
    expect(calls[0]).toEqual({
      menu_button: { type: "web_app", text: "fikrhaq", web_app: { url: "https://fikr-mu.vercel.app/tma" } },
    });
  });

  it("describes the bot in Uzbek by default and in Russian only for ru clients", async () => {
    const descriptions: { text: string; lang?: string }[] = [];
    const api = {
      setMyDescription: async (text: string, other?: { language_code?: string }) =>
        descriptions.push({ text, lang: other?.language_code }),
      setMyShortDescription: async () => true,
    };
    await setupDescriptions(api as never);
    // Первый вызов — без language_code: его видят все, у кого Telegram не на русском.
    expect(descriptions[0]!.lang).toBeUndefined();
    expect(descriptions[0]!.text).toBe(descriptions.find((d) => d.lang === "uz")!.text);
    expect(descriptions[0]!.text).toContain("fikrhaq");
    const ru = descriptions.find((d) => d.lang === "ru")!.text;
    expect(ru).not.toBe(descriptions[0]!.text);
    expect(ru).toMatch(/[\u0400-\u04ff]/);
  });

  it("accepts inline queries for the share button", () => {
    expect(ALLOWED_UPDATES).toContain("inline_query");
  });
});
