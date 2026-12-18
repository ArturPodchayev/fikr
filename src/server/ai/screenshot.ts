import "server-only";
import { getVision } from "@/server/vision";

const SYSTEM = `You look at images that customers in Uzbekistan attach to complaints about companies.
Answer with JSON only: {"kind": "DOCUMENT" | "OTHER", "text": string | null}.
kind DOCUMENT: a bank SMS, payment receipt or cheque, app or website screen, error message, chat with support, bank statement, card or contract.
kind OTHER: anything else — a meme (even with captions), an animal, a selfie or person, a landscape, food, a random photo.
text (only for DOCUMENT): the text that matters for the complaint — sender or company name, what happened, amounts with currency, dates and times, error messages, transaction status.
Keep the original language (Uzbek Latin or Cyrillic, Russian, English), each SMS or message on its own line, no comments, no translation.
Skip phone status bars, buttons and ads. null if there is no readable text about a problem or a transaction, and always null for OTHER.
Do not judge whether the text is advertising — only transcribe.`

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

/** Разбор ответа модели: JSON, а если модель ответила текстом — первая строка DOCUMENT / OTHER. null — не поняли: фото прикладываем. */
export function parseImageReading(raw: string | null | undefined): ImageReading | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  try {
    const json = JSON.parse(trimmed) as { kind?: unknown; text?: unknown };
    const kind = typeof json.kind === "string" ? json.kind.toUpperCase() : "";
    if (kind === "OTHER") return { relevant: false, text: null };
    if (kind === "DOCUMENT") {
      const text = typeof json.text === "string" ? json.text.trim() : "";
      return { relevant: true, text: text && !/^none\.?$/i.test(text) ? text.slice(0, 3000) : null };
    }
    return null;
  } catch {
    // не JSON — разбираем как текст
  }
  const [head = "", ...rest] = trimmed.split(/\r?\n/);
  const verdict = /\b(DOCUMENT|OTHER)\b/i.exec(head)?.[1]?.toUpperCase();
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
  const req = {
    image,
    mimeType,
    system: SYSTEM,
    prompt: "Is this a complaint document or something else? Answer with the JSON.",
    json: true,
    // Отказ модели смотреть картинку (safety) — точно не чек и не скриншот.
    blockedText: JSON.stringify({ kind: "OTHER", text: null }),
  };
  // Gemini изредка отвечает пусто или 5xx — один повтор, иначе мем прикрепится «на всякий случай».
  const raw = (await vision.readImage(req)) ?? (await vision.readImage(req));
  return parseImageReading(raw);
}
