import { describe, expect, it } from "vitest";
import { blockReason, decideKind, mentionsPrivatePerson, publishDecision, type ComplaintFeatures } from "./complaint-kind";

const full: ComplaintFeatures = { hasCompany: true, hasEvent: true, hasWhen: true, hasAsk: true, personal: true };

describe("decideKind", () => {
  it("case: company + event + (when or ask)", () => {
    expect(decideKind(full)).toEqual({ kind: "case" });
    expect(decideKind({ ...full, hasWhen: false })).toEqual({ kind: "case" });
    expect(decideKind({ ...full, hasAsk: false })).toEqual({ kind: "case" });
  });

  it("signal: company + event, but a general outage, not a personal case", () => {
    expect(decideKind({ ...full, personal: false, hasWhen: false, hasAsk: false })).toEqual({ kind: "signal" });
    expect(decideKind({ ...full, personal: false })).toEqual({ kind: "signal" });
  });

  it("otherwise asks exactly for the missing part", () => {
    expect(decideKind({ ...full, hasCompany: false })).toEqual({ missing: "company" });
    expect(decideKind({ ...full, hasEvent: false })).toEqual({ missing: "event" });
    expect(decideKind({ ...full, hasWhen: false, hasAsk: false })).toEqual({ missing: "when_or_ask" });
    // Оценка без события — даже если звучит как «всё не работает».
    expect(decideKind({ ...full, hasEvent: false, personal: false })).toEqual({ missing: "event" });
  });

  it("no LLM answer → case, as before", () => {
    expect(decideKind(null)).toEqual({ kind: "case" });
    expect(decideKind(undefined)).toEqual({ kind: "case" });
  });
});

describe("publishDecision", () => {
  it("after the question, a missing when/ask still publishes as a case", () => {
    expect(publishDecision({ ...full, hasWhen: false, hasAsk: false }, true)).toEqual({ kind: "case" });
    expect(publishDecision(null, true)).toEqual({ kind: "case" });
  });

  it("never publishes without a company", () => {
    expect(publishDecision({ ...full, hasCompany: false }, false)).toEqual({ refuse: "company" });
    expect(publishDecision({ ...full, hasCompany: false }, true)).toEqual({ kind: "case" });
  });

  it("no event even after the question: a signal, not a case", () => {
    // «Ужасный банк» — мнение: в блок сбоев идёт, таймер и рейтинг по нему не считаем.
    expect(publishDecision({ ...full, hasEvent: false }, true)).toEqual({ kind: "signal" });
    // Компания важнее: без неё сигнала тоже нет.
    expect(publishDecision({ ...full, hasCompany: false, hasEvent: false }, false)).toEqual({
      refuse: "company",
    });
  });

  it("never publishes insults or ads — even a complete case", () => {
    expect(publishDecision({ ...full, blocked: "insult" }, true)).toEqual({ refuse: "insult" });
    expect(publishDecision({ ...full, blocked: "ad" }, true)).toEqual({ refuse: "ad" });
  });

  it("a private person is refused only while no company is known", () => {
    const person: ComplaintFeatures = { ...full, hasCompany: false, blocked: "private_person" };
    expect(publishDecision(person, false)).toEqual({ refuse: "private_person" });
    // «Сотрудник Hamkorbank» — пользователь выбрал компанию: это жалоба на компанию.
    expect(publishDecision(person, true)).toEqual({ kind: "case" });
  });

  it("an outage stays a signal", () => {
    expect(publishDecision({ ...full, personal: false }, true)).toEqual({ kind: "signal" });
  });
});

describe("private person", () => {
  it.each([
    "Aziz aka pulimni qaytarmadi",
    "Qo'shnim uyimni suv bosdi, to'lamayapti",
    "Taksist Baxtiyor ortiqcha pul oldi",
    "Таксист Бахтиёр взял лишние деньги",
    "Сосед затопил квартиру и не платит",
    "Знакомый занял 2 млн и не отдаёт",
  ])("«%s» mentions a private person", (text) => {
    expect(mentionsPrivatePerson(text)).toBe(true);
  });

  it.each(["Hamkorbank kartamni blokladi", "Uzum Bank перевод не дошёл", "Payme pulimni yechdi, qaytarmayapti"])(
    "«%s» does not",
    (text) => expect(mentionsPrivatePerson(text)).toBe(false),
  );

  it("the heuristic catches what the model missed, but not when a company is named", () => {
    const missed: ComplaintFeatures = { ...full, hasCompany: false, blocked: null };
    expect(blockReason(missed, false, "Aziz aka pulimni qaytarmadi")).toBe("private_person");
    expect(blockReason({ ...missed, hasCompany: true }, true, "Hamkorbank kassiri Aziz aka pulni bermadi")).toBeNull();
    expect(blockReason(null, false, "Сосед затопил квартиру")).toBe("private_person");
  });
});
