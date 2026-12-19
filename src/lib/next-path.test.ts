import { describe, expect, it } from "vitest";
import { safeNextPath } from "./next-path";

describe("safeNextPath", () => {
  it("пропускает путь этого же сайта вместе с префиксом локали", () => {
    expect(safeNextPath("/admin", "/me")).toBe("/admin");
    expect(safeNextPath("/ru/media?seg=retail", "/me")).toBe("/ru/media?seg=retail");
  });

  it("не пускает чужой origin ни одним из написаний", () => {
    for (const bad of ["//evil.com", "/\\evil.com", "https://evil.com", "evil.com", "http:/x"]) {
      expect(safeNextPath(bad, "/me")).toBe("/me");
    }
  });

  it("отбрасывает перевод строки и слишком длинный путь", () => {
    expect(safeNextPath("/ok\nLocation: /evil", "/me")).toBe("/me");
    expect(safeNextPath(`/${"a".repeat(600)}`, "/me")).toBe("/me");
  });

  it("пустое значение и массив из searchParams", () => {
    expect(safeNextPath(undefined, "/cabinet")).toBe("/cabinet");
    expect(safeNextPath("", "/cabinet")).toBe("/cabinet");
    expect(safeNextPath(["/ru/media"], "/cabinet")).toBe("/ru/media");
  });
});
