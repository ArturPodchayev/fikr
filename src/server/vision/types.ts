export type VisionProviderName = "gemini";

export interface VisionImageRequest {
  image: Uint8Array;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  system: string;
  prompt: string;
  maxTokens?: number;
  /** Ответ строго JSON (Gemini responseMimeType). */
  json?: boolean;
  /** Что вернуть, если модель отказалась смотреть картинку (safety): иначе — null. */
  blockedText?: string;
}

/** Чтение картинок (скриншоты, фото чеков). Отдельно от LLM: текст пишет DeepSeek. */
export interface VisionProvider {
  readonly name: VisionProviderName;
  /** null — ошибка, таймаут или пустой ответ; вызывающий просто прикладывает фото. */
  readImage(req: VisionImageRequest): Promise<string | null>;
}

/** Бот ждёт в фоне, но не дольше функции Vercel. */
export const VISION_TIMEOUT_MS = 20_000;
