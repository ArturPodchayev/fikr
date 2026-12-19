import { describe, expect, it } from "vitest";
import { OFFER_VERSION, parseOffer, sectionId } from "./document";

const MD = `# Публичная оферта для физических лиц

Fikr Haq. Публичная оферта

Редакция от 20 декабря 2026 г.

## 1. Термины
- Сервис: сайт fikrhaq.uz.
- Оператор: Fikr Haq.

## 2. Предмет и акцепт

2.1. Первый абзац.

2.2. Второй абзац.
`;

describe("оферта", () => {
  it("разбирает шапку, разделы, списки и абзацы", () => {
    const doc = parseOffer(MD);
    expect(doc.title).toBe("Публичная оферта для физических лиц");
    expect(doc.lead).toEqual(["Fikr Haq. Публичная оферта", "Редакция от 20 декабря 2026 г."]);
    expect(doc.sections.map((s) => s.id)).toEqual(["p1", "p2"]);
    expect(doc.sections[0].blocks).toEqual([
      { kind: "list", items: ["Сервис: сайт fikrhaq.uz.", "Оператор: Fikr Haq."] },
    ]);
    expect(doc.sections[1].blocks).toEqual([
      { kind: "text", text: "2.1. Первый абзац." },
      { kind: "text", text: "2.2. Второй абзац." },
    ]);
  });

  it("якорь берёт номер раздела, а не порядок в файле", () => {
    expect(sectionId("10. Персональные данные", 3)).toBe("p10");
    expect(sectionId("Без номера", 3)).toBe("p4");
  });

  it("версия оферты — утверждённая редакция", () => {
    expect(OFFER_VERSION).toBe("2026-12-20");
  });
});
