import "server-only";
import { serverEnv, type ServerEnv } from "@/env";
import { GeminiVision } from "./gemini";
import type { VisionProvider, VisionProviderName } from "./types";

export type { VisionImageRequest, VisionProvider } from "./types";

/** VISION_PROVIDER явно, иначе — Gemini, если есть ключ. Текст (LLM) от этого не зависит. */
export function selectVisionProvider(env: ServerEnv): VisionProviderName | null {
  if (env.VISION_PROVIDER === "none") return null;
  return env.GEMINI_API_KEY ? "gemini" : null;
}

let cached: { provider: VisionProvider | null } | undefined;

/** null — читать картинки нечем: фото просто прикладываются к жалобе. */
export function getVision(): VisionProvider | null {
  if (!cached) {
    const env = serverEnv();
    const name = selectVisionProvider(env);
    cached = {
      provider: name === "gemini" ? new GeminiVision(env.GEMINI_API_KEY!, env.GEMINI_VISION_MODEL) : null,
    };
  }
  return cached.provider;
}
