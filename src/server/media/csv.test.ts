import { describe, expect, it } from "vitest";
import { csvCell, csvFileName, toCsv } from "./csv";

describe("csvCell", () => {
  it("оставляет обычный текст как есть", () => {
    expect(csvCell("Hamkorbank")).toBe("Hamkorbank");
  });

  it("берёт в кавычки поле с разделителем и удваивает кавычки", () => {
    expect(csvCell('Ipak Yo\'li; "банк"')).toBe('"Ipak Yo\'li; ""банк"""');
  });

  it("пишет дробь через запятую: иначе русский Excel видит текст", () => {
    expect(csvCell(4.52)).toBe("4,52");
  });

  it("пустая ячейка вместо null и не-числа", () => {
    expect(csvCell(null)).toBe("");
    expect(csvCell(Number.NaN)).toBe("");
  });
});

describe("toCsv", () => {
  it("ставит BOM, разделитель и CRLF", () => {
    const csv = toCsv(["банк", "оценка"], [["Humo", 4.1], ["Click", null]]);
    expect(csv).toBe("\ufeffбанк;оценка\r\nHumo;4,1\r\nClick;\r\n");
  });
});

describe("csvFileName", () => {
  it("склеивает части и пропускает пустые", () => {
    expect(csvFileName(["business", null, "2026-12-20"])).toBe(
      "fikrhaq-market-business-2026-12-20.csv",
    );
  });
});
