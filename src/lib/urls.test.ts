import { describe, expect, it } from "vitest";
import { banksUrl, companyUrl, complaintUrl } from "./urls";

describe("urls", () => {
  it("uses no prefix for uz and /ru for ru", () => {
    expect(complaintUrl(7)).toMatch(/\/c\/7$/);
    expect(complaintUrl(7, "uz")).not.toContain("/ru/");
    expect(complaintUrl(7, "ru")).toMatch(/\/ru\/c\/7$/);
    expect(banksUrl("ru")).toMatch(/\/ru\/banks$/);
    expect(banksUrl("uz")).toMatch(/[^u]\/banks$/);
    expect(companyUrl("nbu", "ru")).toMatch(/\/ru\/company\/nbu$/);
  });
});
