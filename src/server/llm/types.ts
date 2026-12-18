import type { z } from "zod";

export type LlmProviderName = "deepseek" | "anthropic" | "speko";

/** fast — классификация и разметка; writer — тексты для людей. */
export type LlmTier = "fast" | "writer";

export interface LlmRequest {
  tier: LlmTier;
  system: string;
  /**
   * Большой стабильный контекст (справочники). Провайдеры с кэшем
   * помечают его как кэшируемый; остальные просто дописывают к system.
   */
  context?: string;
  user: string;
  maxTokens?: number;
  /** Язык ответа — нужен Speko для маршрутизации. */
  lang?: "uz" | "ru";
}

/** Картинка для моделей со зрением (скриншоты к жалобам). */
export interface LlmImageRequest {
  image: Uint8Array;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  system: string;
  prompt: string;
  maxTokens?: number;
}

/** Сырой вызов модели: реализуют провайдеры. null = отказ или ошибка. */
export interface LlmBackend {
  readonly name: LlmProviderName;
  complete(req: LlmRequest & { json: boolean }): Promise<string | null>;
  /** Есть только у провайдеров со зрением. */
  completeImage?(req: LlmImageRequest): Promise<string | null>;
}

/** То, чем пользуются фичи (classify / draftReply / regulatorAppeal). */
export interface LlmProvider {
  readonly name: LlmProviderName;
  completeText(req: LlmRequest): Promise<string | null>;
  /** JSON по zod-схеме; null, если модель не выдала валидный объект. */
  completeJson<T extends z.ZodType>(schema: T, req: LlmRequest): Promise<z.infer<T> | null>;
  /** undefined — провайдер не видит картинки (DeepSeek); null — ошибка или отказ. */
  readImage?(req: LlmImageRequest): Promise<string | null>;
}

/** Бот ждёт ответа синхронно — один вызов не должен съесть webhook. */
export const LLM_TIMEOUT_MS = 25_000;
