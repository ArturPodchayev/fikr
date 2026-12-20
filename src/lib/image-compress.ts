/**
 * Сжатие фото на телефоне перед отправкой: снимок с камеры весит 3–8 МБ и бывает
 * в HEIC, а сервер принимает JPEG/PNG/WebP до 3 МБ. Перерисовываем в JPEG по длинной
 * стороне до MAX_SIDE — текст скриншота остаётся читаемым, файл обычно 200–600 КБ.
 */

const MAX_SIDE = 2000;
const QUALITY = 0.85;
/** Уже маленький JPEG/PNG/WebP не трогаем: лишнее пережатие портит текст. */
const KEEP_BELOW = 900 * 1024;
const KEEP_TYPES = ["image/jpeg", "image/png", "image/webp"];

export interface CompressedImage {
  file: File;
  /** Превью для формы: object URL, освободить через URL.revokeObjectURL. */
  previewUrl: string;
}

async function decode(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; close(): void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch {
      // Safari старых версий: падаем на <img>.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

/** Сколько ждём перерисовку: большой HEIC на старом iPhone может не декодироваться вовсе. */
const DECODE_TIMEOUT_MS = 7000;
const ACCEPT_AS_IS = 3 * 1024 * 1024;

/**
 * null — картинку не прочитать и как есть она не подходит. Если сжать не вышло
 * (или слишком долго), а исходник — JPEG/PNG/WebP до 3 МБ, отдаём исходник.
 */
export async function compressImage(file: File): Promise<CompressedImage | null> {
  const asIs = (): CompressedImage | null =>
    KEEP_TYPES.includes(file.type) && file.size <= ACCEPT_AS_IS
      ? { file, previewUrl: URL.createObjectURL(file) }
      : null;
  const timeout = new Promise<"timeout">((resolve) => window.setTimeout(() => resolve("timeout"), DECODE_TIMEOUT_MS));
  const result = await Promise.race([shrink(file).catch(() => null), timeout]);
  if (result === "timeout" || result === null) return asIs();
  return result;
}

async function shrink(file: File): Promise<CompressedImage | null> {
  if (KEEP_TYPES.includes(file.type) && file.size <= KEEP_BELOW) {
    return { file, previewUrl: URL.createObjectURL(file) };
  }
  let decoded: Awaited<ReturnType<typeof decode>>;
  try {
    decoded = await decode(file);
  } catch {
    return null;
  }
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(decoded.width, decoded.height));
    const width = Math.max(1, Math.round(decoded.width * scale));
    const height = Math.max(1, Math.round(decoded.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    // Прозрачный PNG на белом, а не на чёрном.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(decoded.source, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", QUALITY));
    if (!blob) return null;
    const name = `${(file.name.replace(/\.[^.]+$/, "") || "photo").slice(0, 40)}.jpg`;
    const out = new File([blob], name, { type: "image/jpeg", lastModified: Date.now() });
    return { file: out, previewUrl: URL.createObjectURL(out) };
  } finally {
    decoded.close();
  }
}

/** «340 КБ», «1,2 МБ»: подпись под превью. */
export function formatBytes(bytes: number, locale: string): string {
  const fmt = new Intl.NumberFormat(locale === "ru" ? "ru-RU" : "uz-UZ", { maximumFractionDigits: 1 });
  const mb = locale === "ru" ? "МБ" : "MB";
  const kb = locale === "ru" ? "КБ" : "KB";
  return bytes >= 1024 * 1024 ? `${fmt.format(bytes / 1024 / 1024)} ${mb}` : `${Math.max(1, Math.round(bytes / 1024))} ${kb}`;
}
