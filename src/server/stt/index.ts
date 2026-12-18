import "server-only";
import { serverEnv } from "@/env";
import { FallbackStt } from "./fallback";
import { SpekoOneShotStt, SpekoRouterJobsStt } from "./speko";
import type { SpeechToText } from "./types";

export * from "./types";

/**
 * Цепочка распознавания. Порядок по данным Speko:
 *  1. ElevenLabs Scribe — явно заявляет узбекский (Good) и русский (Excellent), сам определяет язык;
 *  2. OpenAI transcribe через Speko;
 *  3. Router jobs — принимает OGG/Opus гарантированно, если (A) не примет формат.
 * Другой STT-провайдер добавляется в этот список без изменений в боте.
 */
export function buildSttChain(apiKey: string): SpeechToText[] {
  return [
    new SpekoOneShotStt({ apiKey, pinProvider: "elevenlabs", autoLanguage: true, timeoutMs: 12_000 }),
    new SpekoOneShotStt({ apiKey, pinProvider: "openai", timeoutMs: 12_000 }),
    new SpekoRouterJobsStt(apiKey, { timeoutMs: 20_000 }),
  ];
}

let cached: SpeechToText | null | undefined;

/** null — STT не настроен (нет ключа), бот попросит написать текстом. */
export function getSpeechToText(): SpeechToText | null {
  if (cached === undefined) {
    const key = serverEnv().SPEKO_API_KEY;
    // Бюджет: STT ≤ ~32 с + LLM ≤ 25 с укладываются в maxDuration = 60 функции webhook.
    cached = key ? new FallbackStt(buildSttChain(key), undefined, { startBudgetMs: 20_000 }) : null;
  }
  return cached;
}
