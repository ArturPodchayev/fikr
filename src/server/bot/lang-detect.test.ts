import { describe, expect, it } from "vitest";
import { detectTextLang } from "./lang-detect";

describe("detectTextLang", () => {
  it.each([
    ["Хамкорбанк заблокировал карту, третий день жду ответа", "ru"],
    ["Kartamdan 2 mln so'm yechildi, bank javob bermayapti", "uz"],
    ["Картамдан пул ечилди, банк жавоб бермаяпти ва қўнғироқ қилсам", "uz"],
    ["Ya uzhe nedelyu zhdu, spisali dengi s karty, pochemu", "ru"],
    ["TBC karta", null],
    ["ok", null],
  ])("%s → %s", (text, expected) => {
    expect(detectTextLang(text)).toBe(expected);
  });
});
