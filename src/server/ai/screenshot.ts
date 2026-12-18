import "server-only";
import { getLlm } from "@/server/llm";

const SYSTEM = `You read screenshots that customers in Uzbekistan attach to complaints about companies (bank apps, payment receipts, SMS, chats with support).
Transcribe only the text that describes the problem: messages, errors, amounts, dates, company names. Keep the original language (Uzbek or Russian). No comments, no translation, no markdown.
If the image has no readable text about a problem, answer exactly NONE.`;

/** Можно ли прочитать скриншот текущим LLM-провайдером (DeepSeek — нет). */
export function canReadScreenshots(): boolean {
  return Boolean(getLlm()?.readImage);
}

/**
 * Текст со скриншота для жалобы. null — провайдер не видит картинки,
 * ошибка или на картинке нечего читать: фото тогда просто прикладываем.
 */
export async function extractScreenshotText(image: Uint8Array): Promise<string | null> {
  const llm = getLlm();
  if (!llm?.readImage) return null;
  const text = await llm.readImage({
    image,
    mimeType: "image/jpeg",
    system: SYSTEM,
    prompt: "Transcribe the problem text from this screenshot.",
  });
  if (!text || /^none\.?$/i.test(text.trim())) return null;
  return text.trim().slice(0, 3000);
}
