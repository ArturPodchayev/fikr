import { describe, expect, it } from "vitest";
import { decideKind, decideThanks, publishDecision } from "@/server/ai/complaint-kind";
import { looksLikeGratitude, mentionsWhoHelped } from "@/server/ai/heuristics";
import { THANKS_COOLDOWN_DAYS, thanksCooldownPassed, thanksCounts, thanksCountsForRating } from "./thanks";

const DAY = 24 * 60 * 60_000;
const base = {
  hasCompany: true,
  hasEvent: true,
  hasWhen: false,
  hasAsk: false,
  personal: true,
  gratitude: true,
  hasWho: true,
};

describe("decideThanks", () => {
  it("публикует «Спасибо», когда названо кто помог и что сделал", () => {
    expect(decideThanks(base)).toEqual({ kind: "thanks" });
    expect(decideKind(base)).toEqual({ kind: "thanks" });
  });

  it("без «кто» переспрашивает", () => {
    expect(decideKind({ ...base, hasWho: false })).toEqual({ missing: "thanks_who" });
  });

  it("без «что сделал» переспрашивает", () => {
    expect(decideKind({ ...base, hasEvent: false })).toEqual({ missing: "thanks_what" });
  });

  it("«лучший банк!!!» без фактов публикуется обычным отзывом, а не «Спасибо»", () => {
    const empty = { ...base, hasEvent: false, hasWho: false };
    expect(publishDecision(empty, true)).toEqual({ kind: "case" });
  });

  it("не ломает обычные жалобы: без gratitude путь прежний", () => {
    expect(decideKind({ ...base, gratitude: false, hasWhen: true })).toEqual({ kind: "case" });
    expect(decideKind({ ...base, gratitude: false, personal: false })).toEqual({ kind: "signal" });
  });
});

describe("эвристика благодарности", () => {
  it("ловит «спасибо» и «rahmat»", () => {
    expect(looksLikeGratitude("Спасибо, в отделении всё решили за 15 минут")).toBe(true);
    expect(looksLikeGratitude("Rahmat, kassir yordam berdi")).toBe(true);
  });

  it("не считает благодарностью жалобу с вежливым «спасибо»", () => {
    expect(looksLikeGratitude("Деньги не вернули, спасибо за внимание")).toBe(false);
    expect(looksLikeGratitude("Pul kelmadi, rahmat")).toBe(false);
  });

  it("видит, назван ли кто помог", () => {
    expect(mentionsWhoHelped("сотрудник отделения на Амира Темура")).toBe(true);
    expect(mentionsWhoHelped("kassir hammasini tushuntirdi")).toBe(true);
    expect(mentionsWhoHelped("просто хороший банк")).toBe(false);
  });
});

describe("зачёт благодарности в рейтинг", () => {
  it("от анонимного телеграм-аккаунта не засчитывается", () => {
    expect(thanksCountsForRating("telegram")).toBe(false);
    expect(thanksCountsForRating("phone")).toBe(true);
    expect(thanksCountsForRating("able")).toBe(true);
  });

  it("одна благодарность компании в неделю", () => {
    const now = new Date("2026-12-19T12:00:00Z");
    expect(thanksCooldownPassed(null, now)).toBe(true);
    expect(thanksCooldownPassed(new Date(now.getTime() - 2 * DAY), now)).toBe(false);
    expect(
      thanksCooldownPassed(new Date(now.getTime() - THANKS_COOLDOWN_DAYS * DAY), now),
    ).toBe(true);
  });

  it("считается только при обоих условиях сразу", () => {
    const now = new Date("2026-12-19T12:00:00Z");
    expect(thanksCounts({ trustLevel: "phone", lastThanksAt: null, now })).toBe(true);
    expect(thanksCounts({ trustLevel: "telegram", lastThanksAt: null, now })).toBe(false);
    expect(
      thanksCounts({ trustLevel: "phone", lastThanksAt: new Date(now.getTime() - DAY), now }),
    ).toBe(false);
  });
});
