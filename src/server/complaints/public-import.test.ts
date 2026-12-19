import { describe, expect, it } from "vitest";
import {
  extractSourceUrl,
  messageText,
  pickCandidates,
  textWithoutLink,
  type ExportMessage,
} from "./public-import";

const long = (n = 200) => "Списали комиссию без предупреждения, в поддержке отказали. ".repeat(4).slice(0, n);

const msg = (over: Partial<ExportMessage> & { id: number }): ExportMessage => ({
  from: "Julia Ivanova",
  date: "2026-12-19T17:40:00",
  ...over,
});

const WINDOW = { from: "Julia Ivanova", since: "2026-12-19T17:37", until: "2026-12-19T18:14:59" };

describe("messageText", () => {
  it("reads a plain string", () => {
    expect(messageText({ id: 1, text: "привет" })).toBe("привет");
  });

  it("joins the parts Telegram splits links and mentions into", () => {
    expect(
      messageText({ id: 1, text: [{ type: "mention", text: "@bot" }, " текст ", { type: "link", text: "ссылка" }] }),
    ).toBe("@bot текст ссылка");
  });

  it("is empty when there is no text", () => {
    expect(messageText({ id: 1 })).toBe("");
  });
});

describe("extractSourceUrl", () => {
  it("finds the post link and drops the trailing question mark", () => {
    expect(extractSourceUrl("текст\n\nhttps://www.facebook.com/share/p/1Ca4XnSVR5/?")).toBe(
      "https://www.facebook.com/share/p/1Ca4XnSVR5",
    );
  });

  it("normalizes the same post to one key", () => {
    const a = extractSourceUrl("https://facebook.com/share/p/ABC/");
    const b = extractSourceUrl("https://www.facebook.com/share/p/ABC/?");
    expect(a).toBe("https://facebook.com/share/p/ABC");
    expect(b).toBe("https://www.facebook.com/share/p/ABC");
  });

  it("is null without a link", () => {
    expect(extractSourceUrl("Я ж говорю")).toBeNull();
  });
});

describe("textWithoutLink", () => {
  it("keeps the complaint text and removes the link", () => {
    expect(textWithoutLink("Не приходит кешбэк.\n\nhttps://www.facebook.com/share/p/A1/?")).toBe(
      "Не приходит кешбэк.",
    );
  });
});

describe("pickCandidates", () => {
  const link = (s: string) => `\n\nhttps://www.facebook.com/share/p/${s}/?`;

  it("takes a long post with a link from the right author in the window", () => {
    const { candidates } = pickCandidates([msg({ id: 1, text: long() + link("A1") })], WINDOW);
    expect(candidates).toHaveLength(1);
    expect(candidates[0]!.url).toBe("https://www.facebook.com/share/p/A1");
    expect(candidates[0]!.text).not.toContain("facebook.com");
  });

  it("ignores other authors without counting them as skipped", () => {
    const res = pickCandidates([msg({ id: 2, from: "Said", text: long() + link("A2") })], WINDOW);
    expect(res.candidates).toHaveLength(0);
    expect(res.skipped).toHaveLength(0);
  });

  it("skips messages outside the window", () => {
    const res = pickCandidates(
      [msg({ id: 3, date: "2026-12-19T19:00:00", text: long() + link("A3") })],
      WINDOW,
    );
    expect(res.candidates).toHaveLength(0);
    expect(res.skipped[0]).toMatchObject({ id: 3, reason: "window" });
  });

  it("skips team chatter and mentions: no link", () => {
    const res = pickCandidates(
      [msg({ id: 4, text: "Я ж говорю" }), msg({ id: 5, text: [{ type: "mention", text: "@bekabdik" }] })],
      WINDOW,
    );
    expect(res.candidates).toHaveLength(0);
    expect(res.skipped.map((s) => s.reason)).toEqual(["no_link", "no_link"]);
  });

  it("skips a short question even with a link", () => {
    const res = pickCandidates(
      [msg({ id: 6, text: "Кто нибудь может объяснить за что сняли эту сумму?" + link("A6") })],
      WINDOW,
    );
    expect(res.skipped[0]).toMatchObject({ id: 6, reason: "too_short" });
  });

  it("keeps one candidate when the same post was forwarded twice", () => {
    const res = pickCandidates(
      [msg({ id: 7, text: long() + link("A7") }), msg({ id: 8, text: long() + link("A7") })],
      WINDOW,
    );
    expect(res.candidates.map((c) => c.id)).toEqual([7]);
  });

  it("marks a post that had a photo", () => {
    const { candidates } = pickCandidates(
      [msg({ id: 9, photo: "photos/1.jpg", text: long() + link("A9") })],
      WINDOW,
    );
    expect(candidates[0]!.hasPhoto).toBe(true);
  });
});
