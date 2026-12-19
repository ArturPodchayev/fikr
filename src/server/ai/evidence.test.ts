import { describe, expect, it } from "vitest";
import { factsLine, hasFacts, parseEvidence, piiRects } from "./evidence";

const full = JSON.stringify({
  kind: "DOCUMENT",
  text: "Hamkorbank: с карты списано 200 000 сум",
  facts: { amount: 200000, currency: "uzs", date: "2026-12-18", company: "Hamkorbank" },
  pii: [
    { label: "card", box_2d: [100, 200, 160, 800] },
    { label: "name", box_2d: [300, 100, 340, 500] },
  ],
});

describe("parseEvidence", () => {
  it("reads the facts and the regions to black out", () => {
    const res = parseEvidence(full);
    expect(res).toMatchObject({
      relevant: true,
      facts: { amount: 200000, currency: "UZS", date: "2026-12-18", company: "Hamkorbank" },
    });
    expect(res!.pii.map((p) => p.label)).toEqual(["card", "name"]);
  });

  it("keeps a document without facts readable", () => {
    const res = parseEvidence(JSON.stringify({ kind: "DOCUMENT", text: "ошибка оплаты" }));
    expect(res).toMatchObject({ relevant: true, text: "ошибка оплаты", pii: [] });
    expect(hasFacts(res!.facts)).toBe(false);
  });

  it("drops a meme the same way as before", () => {
    expect(parseEvidence(JSON.stringify({ kind: "OTHER", text: null }))).toMatchObject({ relevant: false });
  });

  it("is null when the model answered with nonsense", () => {
    expect(parseEvidence("¯\\_(ツ)_/¯")).toBeNull();
    expect(parseEvidence(null)).toBeNull();
  });

  it("ignores broken boxes and junk labels", () => {
    const res = parseEvidence(
      JSON.stringify({
        kind: "DOCUMENT",
        text: "t",
        pii: [
          { label: "card", box_2d: [10, 10, 5, 50] }, // перевёрнутая
          { label: "card", box_2d: [10, 10, 50] }, // не четыре числа
          { label: "address", box_2d: [10, 10, 50, 50] }, // не наш тип
          { label: "phone", box_2d: [0, 0, 1200, 50] }, // вне 0..1000
          { label: "phone", box_2d: [10, 10, 50, 50] },
        ],
      }),
    );
    expect(res!.pii).toEqual([{ label: "phone", box: [10, 10, 50, 50] }]);
  });

  it("rejects an amount that is not a positive number", () => {
    const res = parseEvidence(JSON.stringify({ kind: "DOCUMENT", text: "t", facts: { amount: -5, currency: "сум" } }));
    expect(res!.facts).toEqual({ amount: null, currency: null, date: null, company: null });
  });
});

describe("piiRects", () => {
  it("converts 0..1000 boxes into pixels with padding", () => {
    const rects = piiRects([{ label: "card", box: [100, 200, 200, 400] }], 1000, 1000, 5);
    expect(rects).toEqual([{ left: 195, top: 95, width: 210, height: 110 }]);
  });

  it("never goes outside the image", () => {
    const rects = piiRects([{ label: "card", box: [0, 0, 1000, 1000] }], 400, 300, 10);
    expect(rects).toEqual([{ left: 0, top: 0, width: 400, height: 300 }]);
  });
});

describe("factsLine", () => {
  it("joins amount, date and company", () => {
    expect(factsLine({ amount: 200000, currency: "UZS", date: "2026-12-18", company: "Hamkorbank" })).toBe(
      "200 000 UZS · 18.12.2026 · Hamkorbank",
    );
  });

  it("is empty without facts", () => {
    expect(factsLine({ amount: null, currency: null, date: null, company: null })).toBe("");
  });
});
