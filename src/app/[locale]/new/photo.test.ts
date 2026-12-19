import { describe, expect, it } from "vitest";
import { MAX_PHOTO_BYTES, PHOTO_ACCEPT, photoError } from "./photo";

describe("photoError", () => {
  it("пустое поле — не ошибка", () => {
    expect(photoError(null)).toBeNull();
    expect(photoError(undefined)).toBeNull();
    expect(photoError({ type: "image/jpeg", size: 0 })).toBeNull();
  });

  it("пропускает картинки", () => {
    expect(photoError({ type: "image/jpeg", size: 1000 })).toBeNull();
    expect(photoError({ type: "image/png", size: 1000 })).toBeNull();
    expect(photoError({ type: "image/webp", size: 1000 })).toBeNull();
  });

  it("не пропускает другие типы", () => {
    expect(photoError({ type: "application/pdf", size: 1000 })).toBe("photo_type");
    expect(photoError({ type: "image/gif", size: 1000 })).toBe("photo_type");
    expect(photoError({ type: "", size: 1000 })).toBe("photo_type");
  });

  it("не пропускает тяжёлые файлы", () => {
    expect(photoError({ type: "image/jpeg", size: MAX_PHOTO_BYTES })).toBeNull();
    expect(photoError({ type: "image/jpeg", size: MAX_PHOTO_BYTES + 1 })).toBe("photo_big");
  });

  it("accept перечисляет те же типы", () => {
    expect(PHOTO_ACCEPT).toBe("image/jpeg,image/png,image/webp");
  });
});
