/** Пределы вложения формы: чистый модуль, его видят и клиент, и server action. */

export const MAX_PHOTO_BYTES = 3 * 1024 * 1024;

export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export const PHOTO_ACCEPT = PHOTO_TYPES.join(",");

export type PhotoError = "photo_type" | "photo_big";

/** null — файла нет или он подходит. */
export function photoError(file: { type: string; size: number } | null | undefined): PhotoError | null {
  if (!file || file.size === 0) return null;
  if (!(PHOTO_TYPES as readonly string[]).includes(file.type)) return "photo_type";
  if (file.size > MAX_PHOTO_BYTES) return "photo_big";
  return null;
}
