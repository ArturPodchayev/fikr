import { describe, expect, it } from "vitest";
import { ALLOWED_UPDATES, botCommands, miniAppUrl, setupCommands } from "./commands";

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
      setChatMenuButton: async (args: unknown) => calls.push(args),
    };
    await setupCommands(api as never, "https://fikr-mu.vercel.app");
    expect(calls[0]).toEqual({
      menu_button: { type: "web_app", text: "fikrhaq", web_app: { url: "https://fikr-mu.vercel.app/tma" } },
    });
  });

  it("accepts inline queries for the share button", () => {
    expect(ALLOWED_UPDATES).toContain("inline_query");
  });
});
