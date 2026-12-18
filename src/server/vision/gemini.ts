import "server-only";
import { VISION_TIMEOUT_MS, type VisionImageRequest, type VisionProvider } from "./types";

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

/**
 * gemini-2.5-flash для новых ключей закрыт (404 «no longer available to new users»),
 * поэтому по умолчанию — 3.5 flash-lite; переопределяется GEMINI_VISION_MODEL.
 */
export const DEFAULT_GEMINI_VISION_MODEL = "gemini-3.5-flash-lite";

/** Переписать текст с картинки — рассуждения не нужны. У 2.x и 3.x это разные параметры. */
export function thinkingConfigFor(model: string): Record<string, unknown> {
  return /^gemini-2\./.test(model) ? { thinkingBudget: 0 } : { thinkingLevel: "minimal" };
}

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
}

/** Gemini generateContent (REST): картинка inline + инструкция. */
export class GeminiVision implements VisionProvider {
  readonly name = "gemini" as const;

  constructor(
    private readonly apiKey: string,
    private readonly model = DEFAULT_GEMINI_VISION_MODEL,
  ) {}

  async readImage(req: VisionImageRequest): Promise<string | null> {
    try {
      const res = await fetch(`${ENDPOINT}/${this.model}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": this.apiKey },
        signal: AbortSignal.timeout(VISION_TIMEOUT_MS),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: req.system }] },
          contents: [
            {
              role: "user",
              parts: [
                { inline_data: { mime_type: req.mimeType, data: Buffer.from(req.image).toString("base64") } },
                { text: req.prompt },
              ],
            },
          ],
          generationConfig: {
            temperature: 0,
            maxOutputTokens: req.maxTokens ?? 1500,
            thinkingConfig: thinkingConfigFor(this.model),
            ...(req.json ? { responseMimeType: "application/json" } : {}),
          },
        }),
      });
      if (!res.ok) {
        console.error(`[vision:gemini] HTTP ${res.status}`, (await res.text()).slice(0, 300));
        return null;
      }
      const data = (await res.json()) as GeminiResponse;
      const candidate = data.candidates?.[0];
      const text = (candidate?.content?.parts ?? [])
        .map((p) => p.text ?? "")
        .join("")
        .trim();
      // Отказ по safety (шок-контент, 18+) — это точно не чек: вызывающий решает, что вернуть.
      const blocked =
        Boolean(data.promptFeedback?.blockReason) ||
        (!text && /SAFETY|PROHIBITED|BLOCKLIST|IMAGE_SAFETY/.test(candidate?.finishReason ?? ""));
      if (blocked) {
        console.warn("[vision:gemini] blocked", data.promptFeedback?.blockReason ?? candidate?.finishReason);
        return req.blockedText ?? null;
      }
      if (!text) console.warn("[vision:gemini] empty answer", candidate?.finishReason);
      return text || null;
    } catch (error) {
      console.error("[vision:gemini] call failed", error);
      return null;
    }
  }
}
