import { describe, expect, it } from "vitest";
import { accepted, cabinetOfferAccepted } from "./consent";
import { OFFER_VERSION } from "./document";

describe("accepted", () => {
  it("совпадение с текущей редакцией", () => {
    expect(accepted(OFFER_VERSION)).toBe(true);
    expect(accepted("2026-01-01")).toBe(false);
    expect(accepted(null)).toBe(false);
  });
});

describe("cabinetOfferAccepted", () => {
  it("свой акцепт текущей редакции пускает в кабинет", () => {
    expect(cabinetOfferAccepted({ offerVersion: OFFER_VERSION, companyOfferAccepted: false })).toBe(true);
  });

  it("акцепт коллеги пускает в кабинет: оферту принимает компания", () => {
    expect(cabinetOfferAccepted({ offerVersion: null, companyOfferAccepted: true })).toBe(true);
  });

  it("никто в компании не принял — экран акцепта", () => {
    expect(cabinetOfferAccepted({ offerVersion: null, companyOfferAccepted: false })).toBe(false);
  });

  it("старая редакция у сотрудника и ни у кого нет новой — спрашиваем снова", () => {
    expect(cabinetOfferAccepted({ offerVersion: "2026-01-01", companyOfferAccepted: false })).toBe(false);
  });

  it("старая редакция у сотрудника, но коллега принял новую — не спрашиваем", () => {
    expect(cabinetOfferAccepted({ offerVersion: "2026-01-01", companyOfferAccepted: true })).toBe(true);
  });
});
