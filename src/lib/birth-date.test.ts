import { describe, expect, it } from "vitest";
import { birthDateError, formatBirthDate, maskBirthDate, parseBirthDate } from "./birth-date";

/** Набор цифр подряд, как с цифровой клавиатуры iPhone. */
function type(keys: string): string {
  let value = "";
  for (const key of keys) {
    const next = value + key;
    value = maskBirthDate(next, value);
  }
  return value;
}

describe("ввод цифрами", () => {
  it("точки подставляются сами", () => {
    expect(type("0")).toBe("0");
    expect(type("01")).toBe("01");
    expect(type("010")).toBe("01.0");
    expect(type("0102")).toBe("01.02");
    expect(type("010219")).toBe("01.02.19");
    expect(type("01021990")).toBe("01.02.1990");
  });

  it("девятая цифра не влезает", () => {
    expect(maskBirthDate("01.02.19901", "01.02.1990")).toBe("01.02.1990");
  });

  it("буквы и пробелы игнорируются", () => {
    expect(maskBirthDate("01a0", "01")).toBe("01.0");
    expect(maskBirthDate("01 02 1990")).toBe("01.02.1990");
  });
});

describe("удаление", () => {
  it("backspace на точке стирает цифру перед ней", () => {
    // Было «01.02», пользователь стёр точку — уходит и «1».
    expect(maskBirthDate("0102", "01.02")).toBe("01.0");
    expect(maskBirthDate("01.021990", "01.02.1990")).toBe("01.02.199");
  });

  it("backspace на цифре стирает только её", () => {
    expect(maskBirthDate("01.02.199", "01.02.1990")).toBe("01.02.199");
    expect(maskBirthDate("01.0", "01.02")).toBe("01.0");
  });

  it("поле можно очистить до конца", () => {
    let value = "01.02.1990";
    for (let i = 0; i < 12 && value; i += 1) value = maskBirthDate(value.slice(0, -1), value);
    expect(value).toBe("");
  });
});

describe("вставка", () => {
  it("принимает и с точками, и без", () => {
    expect(maskBirthDate("01.02.1990")).toBe("01.02.1990");
    expect(maskBirthDate("01021990")).toBe("01.02.1990");
    expect(maskBirthDate("1990-02-01")).toBe("19.90.0201");
    expect(maskBirthDate("01/02/1990")).toBe("01.02.1990");
  });

  it("лишние цифры при вставке отбрасываются", () => {
    expect(maskBirthDate("010219901234")).toBe("01.02.1990");
  });
});

describe("разбор и проверка", () => {
  it("несуществующие даты не принимаются", () => {
    expect(parseBirthDate("31.02.1990")).toBeNull();
    expect(parseBirthDate("00.00.0000")).toBeNull();
    expect(parseBirthDate("32.01.1990")).toBeNull();
    expect(parseBirthDate("01.13.1990")).toBeNull();
    expect(parseBirthDate("01.02.1899")).toBeNull();
    expect(parseBirthDate("29.02.2000")).toEqual({ day: 29, month: 2, year: 2000 });
  });

  it("сообщает, чего не хватает", () => {
    const now = new Date("2026-12-19T12:00:00Z");
    expect(birthDateError("01.02.19", now)).toBe("incomplete");
    expect(birthDateError("31.02.1990", now)).toBe("invalid");
    expect(birthDateError("01.02.2030", now)).toBe("invalid");
    expect(birthDateError("01.02.1990", now)).toBeNull();
  });

  it("младше 14 лет — нельзя", () => {
    const now = new Date("2026-12-19T12:00:00Z");
    expect(birthDateError("20.12.2012", now)).toBe("too_young");
    expect(birthDateError("19.12.2012", now)).toBeNull();
    expect(birthDateError("01.01.2020", now)).toBe("too_young");
  });

  it("formatBirthDate работает и отдельно", () => {
    expect(formatBirthDate("0102")).toBe("01.02");
    expect(formatBirthDate("")).toBe("");
  });
});
