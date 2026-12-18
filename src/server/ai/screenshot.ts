import "server-only";
import { getVision } from "@/server/vision";

const SYSTEM = `You read images that customers in Uzbekistan attach to complaints about companies: bank SMS, payment receipts, app error screens, chats with support.
Transcribe the text that matters for the complaint: sender or company name, what happened, amounts with currency, dates and times, error messages, transaction status.
Keep the original language (Uzbek Latin or Cyrillic, Russian, English). Write each SMS or message on its own line. No comments, no translation, no markdown.
Skip phone status bars, buttons and ads. If the image has no readable text about a problem or a transaction, answer exactly NONE.`;

/** Можно ли читать скриншоты (VISION_PROVIDER / GEMINI_API_KEY). */
export function canReadScreenshots(): boolean {
  return getVision() !== null;
}

/**
 * Текст с фото/скриншота — из него DeepSeek затем собирает жалобу (банк, сумма, дата, тема).
 * null — читать нечем, Gemini упал или текста нет: фото тогда просто прикладываем.
 */
export async function extractScreenshotText(
  image: Uint8Array,
  mimeType: "image/jpeg" | "image/png" | "image/webp" = "image/jpeg",
): Promise<string | null> {
  const vision = getVision();
  if (!vision) return null;
  const text = await vision.readImage({
    image,
    mimeType,
    system: SYSTEM,
    prompt: "Transcribe the complaint-relevant text from this image.",
  });
  if (!text || /^none\.?$/i.test(text.trim())) return null;
  return text.trim().slice(0, 3000);
}
