import { describe, expect, it } from "vitest";
import { isBankWord, SPOKEN_ALIASES, spokenAliasesFor, toCyrillic, withoutBankWord } from "./spoken";

describe("toCyrillic", () => {
  it("пишет узбекскую латиницу так, как её услышит распознаватель по-русски", () => {
    expect(toCyrillic("Hamkorbank")).toBe("хамкорбанк");
    expect(toCyrillic("Ipak Yo'li Bank")).toBe("ипак йули банк");
    expect(toCyrillic("Xalq banki")).toBe("халк банки");
    expect(toCyrillic("Turonbank")).toBe("туронбанк");
  });
});

describe("withoutBankWord", () => {
  it("даёт короткое имя", () => {
    expect(withoutBankWord("Hamkorbank")).toBe("Hamkor");
    expect(withoutBankWord("Tenge Bank")).toBe("Tenge");
    expect(withoutBankWord("Xalq banki")).toBe("Xalq");
    expect(withoutBankWord("SQB (Узпромстройбанк)")).toBe("SQB");
  });

  it("не трогает названия без слова «банк»", () => {
    expect(withoutBankWord("Click")).toBeNull();
    expect(withoutBankWord("Uzum Market")).toBeNull();
  });
});

describe("isBankWord", () => {
  it("узнаёт «банк» в падежах и на двух языках", () => {
    for (const w of ["банк", "банке", "банка", "банком", "банки", "bank", "bankdan", "bankka", "Банк!"]) {
      expect(isBankWord(w)).toBe(true);
    }
    for (const w of ["карта", "перевод", "banan", "баня"]) expect(isBankWord(w)).toBe(false);
  });
});

describe("spokenAliasesFor", () => {
  const bank = (slug: string, name: string) => ({ slug, name, category: "bank" });

  it("ручной словарь попадает в сильные и слабые варианты", () => {
    const hamkor = spokenAliasesFor(bank("hamkorbank", "Hamkorbank"));
    expect(hamkor.strong).toContain("Хамкор");
    expect(hamkor.strong).toContain("Xamkor");

    const kapital = spokenAliasesFor(bank("kapitalbank", "Kapitalbank"));
    expect(kapital.strong).toContain("Капиталбанк");
    // «Капитал» — обычное слово: только рядом со словом «банк».
    expect(kapital.weak).toContain("Капитал");
    expect(kapital.strong).not.toContain("Капитал");
  });

  it("для остальных банков варианты генерируются, но только для голоса", () => {
    const tayanch = spokenAliasesFor(bank("tayanch-bank", "Tayanch Bank"));
    expect(tayanch.strong).toEqual([]);
    expect(tayanch.weak).toEqual(expect.arrayContaining(["Tayanch", "таянч", "таянч банк"]));
  });

  it("машинную транслитерацию в справочник не кладём", () => {
    const beeline = spokenAliasesFor({ slug: "beeline-uz", name: "Beeline", category: "telecom" });
    expect(beeline.strong).toEqual([]);
    expect(beeline.weak).toContain("беелине");
  });

  it("у не-банков короткого имени без «bank» не выдумываем", () => {
    const click = spokenAliasesFor({ slug: "click", name: "Click", category: "payments" });
    expect(click.strong).toContain("Клик");
    // Только машинная транслитерация, и та лишь для голоса.
    expect(click.weak).toEqual(["кликк"]);
  });

  it("словарь покрывает банки из стартового списка", () => {
    for (const slug of ["hamkorbank", "kapitalbank", "tbc-bank", "nbu", "sqb", "uzcard", "click"]) {
      expect(SPOKEN_ALIASES[slug]).toBeDefined();
    }
  });
});
