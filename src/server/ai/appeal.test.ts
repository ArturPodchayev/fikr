import { describe, expect, it } from "vitest";
import { regulatorFor, templateAppeal } from "./appeal";

const base = {
  regulatorName: "Центральный банк Республики Узбекистан",
  companyName: "TBC Bank",
  complaintNumber: 42,
  complaintUrl: "https://fikr.uz/c/42",
  body: "Карта **** **** **** 1234 заблокирована, деньги не возвращают.",
  createdAt: new Date("2026-12-15T10:00:00Z"),
  daysSilent: 3,
  amountUzs: 1_500_000,
};

describe("templateAppeal", () => {
  it("contains the facts and blanks for the customer (ru)", () => {
    const text = templateAppeal({ ...base, lang: "ru" });
    expect(text).toContain("В Центральный банк Республики Узбекистан");
    expect(text).toContain("№42");
    expect(text).toContain("https://fikr.uz/c/42");
    expect(text).toContain("1 500 000 сум");
    expect(text).toContain("**** 1234");
    expect(text).toContain("ФИО: ____________");
  });

  it("is written in Uzbek for uz", () => {
    const text = templateAppeal({ ...base, lang: "uz", amountUzs: null });
    expect(text).toContain("javob bermadi");
    expect(text).not.toContain("summa");
  });
});

describe("regulatorFor", () => {
  it("routes banks and payments to the Central Bank", () => {
    expect(regulatorFor("bank")).toBe("cbu");
    expect(regulatorFor("payments")).toBe("cbu");
    expect(regulatorFor("telecom")).toBe("consumer");
    expect(regulatorFor("services")).toBe("consumer");
  });
});
