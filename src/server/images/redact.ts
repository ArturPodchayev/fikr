import "server-only";
import sharp from "sharp";
import type { Rect } from "@/server/ai/evidence";

/**
 * Закрашивает участки картинки сплошным чёрным. Используется до сохранения:
 * в хранилище попадает только замазанная копия, оригинал мы не пишем никуда.
 */
export async function redactImage(
  bytes: Uint8Array,
  rectsOf: (width: number, height: number) => Rect[],
): Promise<{ bytes: Uint8Array; mimeType: "image/jpeg"; count: number } | null> {
  try {
    const image = sharp(Buffer.from(bytes), { failOn: "none" }).rotate();
    const meta = await image.metadata();
    const width = meta.width ?? 0;
    const height = meta.height ?? 0;
    if (!width || !height) return null;

    const rects = rectsOf(width, height);
    const overlays = rects.map((r) => ({
      input: {
        create: { width: r.width, height: r.height, channels: 4 as const, background: { r: 0, g: 0, b: 0, alpha: 1 } },
      },
      left: r.left,
      top: r.top,
    }));
    const out = await image.composite(overlays).jpeg({ quality: 82 }).toBuffer();
    return { bytes: new Uint8Array(out), mimeType: "image/jpeg", count: rects.length };
  } catch {
    // Не смогли обработать картинку — лучше не сохранять её вовсе, чем сохранить с ПДн.
    return null;
  }
}
