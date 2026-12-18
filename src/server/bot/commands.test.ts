import { describe, expect, it } from "vitest";
import { ALLOWED_UPDATES, botCommands } from "./commands";

describe("botCommands", () => {
  it("lists the same commands in uz and ru with non-empty descriptions", () => {
    for (const lang of ["uz", "ru"] as const) {
      const cmds = botCommands(lang);
      expect(cmds.map((c) => c.command)).toEqual(["new", "my", "now", "help", "lang"]);
      for (const c of cmds) expect(c.description.length).toBeGreaterThan(2);
    }
    expect(botCommands("ru")[0]!.description).not.toBe(botCommands("uz")[0]!.description);
  });

  it("accepts inline queries for the share button", () => {
    expect(ALLOWED_UPDATES).toContain("inline_query");
  });
});
