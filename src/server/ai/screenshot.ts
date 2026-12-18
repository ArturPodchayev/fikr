import "server-only";
import { getVision } from "@/server/vision";

const SYSTEM = `You look at images that customers in Uzbekistan attach to complaints about companies.
First line of your answer — exactly one word:
DOCUMENT if the image is a bank SMS, payment receipt or cheque, app or website screen, error message, chat with support, bank statement, card or contract;
OTHER if it is anything else: a meme, an animal, a selfie or person, a landscape, food, a random photo.
If DOCUMENT, on the next lines transcribe the text that matters for the complaint: sender or company name, what happened, amounts with currency, dates and times, error messages, transaction status.
Keep the original language (Uzbek Latin or Cyrillic, Russian, English). Each SMS or message on its own line. No comments, no translation, no markdown.
Skip phone status bars, buttons and ads. If a DOCUMENT has no readable text about a problem or a transaction, write NONE on the second line.
Do not judge whether the text is advertising — only transcribe.`;

/** Что на фото: документ к жалобе (чек, SMS, скрин) или постороннее (мем, животное, селфи). */
export interface ImageReading {
  relevant: boolean;
  /** Текст документа; null — текста нет. */
  text: string | null;
}

/** Можно ли читать скриншоты (VISION_PROVIDER / GEMINI_API_KEY). */
export function canReadScreenshots(): boolean {
  return getVision() !== null;
}

/** Разбор ответа модели. null — ответ не по формату: тогда фото просто прикладываем. */
export function parseImageReading(raw: string | null | undefined): ImageReading | null {
  if (!raw) return null;
  const [head = "", ...rest] = raw.trim().split(/\r?\n/);
  const verdict = head.trim().replace(/[^a-z]/gi, "").toUpperCase();
  if (verdict === "OTHER") return { relevant: false, text: null };
  if (verdict !== "DOCUMENT") return null;
  const text = rest.join("\n").trim();
  if (!text || /^none\.?$/i.test(text)) return { relevant: true, text: null };
  return { relevant: true, text: text.slice(0, 3000) };
}

/**
 * Фото к жалобе через Gemini: посторонние картинки не прикладываем, из документа
 * берём текст (DeepSeek затем собирает жалобу). null — читать нечем или Gemini упал.
 */
export async function readComplaintImage(
  image: Uint8Array,
  mimeType: "image/jpeg" | "image/png" | "image/webp" = "image/jpeg",
): Promise<ImageReading | null> {
  const vision = getVision();
  if (!vision) return null;
  const raw = await vision.readImage({
    image,
    mimeType,
    system: SYSTEM,
    prompt: "Is this a complaint document (DOCUMENT) or something else (OTHER)? Then transcribe if DOCUMENT.",
  });
  return parseImageReading(raw);
}
