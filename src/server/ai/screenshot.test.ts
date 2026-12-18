import { describe, expect, it } from "vitest";
import { parseImageReading } from "./screenshot";

describe("parseImageReading", () => {
  it("OTHER — not a document, the photo is not attached", () => {
    expect(parseImageReading("OTHER")).toEqual({ relevant: false, text: null });
    expect(parseImageReading("other.")).toEqual({ relevant: false, text: null });
  });
  it("DOCUMENT with text", () => {
    expect(parseImageReading("DOCUMENT\nHamkorbank: karta bloklandi\n2 000 000 so'm")).toEqual({
      relevant: true,
      text: "Hamkorbank: karta bloklandi\n2 000 000 so'm",
    });
  });
  it("DOCUMENT without readable text", () => {
    expect(parseImageReading("DOCUMENT\nNONE")).toEqual({ relevant: true, text: null });
  });
  it("unexpected answer — keep the photo (null)", () => {
    expect(parseImageReading("Here is the text: ...")).toBeNull();
    expect(parseImageReading(null)).toBeNull();
  });
  it("JSON answers (Gemini JSON mode)", () => {
    expect(parseImageReading('{"kind":"OTHER","text":null}')).toEqual({ relevant: false, text: null });
    expect(parseImageReading('```json\n{"kind":"DOCUMENT","text":"Karta *4417: yechildi"}\n```')).toEqual({
      relevant: true,
      text: "Karta *4417: yechildi",
    });
    expect(parseImageReading('{"kind":"DOCUMENT","text":null}')).toEqual({ relevant: true, text: null });
  });
  it("verdict word inside the first line", () => {
    expect(parseImageReading("Answer: OTHER")).toEqual({ relevant: false, text: null });
  });
});
