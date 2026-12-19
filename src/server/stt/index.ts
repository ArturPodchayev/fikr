import "server-only";
import { serverEnv } from "@/env";
import { FallbackStt } from "./fallback";
import { KotibStt } from "./kotib";
import { SpekoOneShotStt, SpekoRouterJobsStt } from "./speko";
import type { SpeechToText } from "./types";

export * from "./types";

/**
 * Цепочка распознавания: первым Kotib AI (узбекская речь — его профиль),
 * дальше Speko как фолбэк. Порядок внутри Speko — по данным Speko:
 *  1. ElevenLabs Scribe — явно заявляет узбекский (Good) и русский (Excellent), сам определяет язык;
 *  2. OpenAI transcribe через Speko;
 *  3. Router jobs — принимает OGG/Opus гарантированно, если (A) не примет формат.
 * Другой STT-провайдер добавляется в этот список без изменений в боте.
 */
export function buildSttChain(apiKey: string | undefined, kotibKey?: string): SpeechToText[] {
  const chain: SpeechToText[] = [];
  if (kotibKey) chain.push(new KotibStt({ apiKey: kotibKey, timeoutMs: 30_000 }));
  if (!apiKey) return chain;
  return [
    ...chain,
    new SpekoOneShotStt({ apiKey, pinProvider: "elevenlabs", autoLanguage: true, timeoutMs: 12_000 }),
    new SpekoOneShotStt({ apiKey, pinProvider: "openai", timeoutMs: 12_000 }),
    new SpekoRouterJobsStt(apiKey, { timeoutMs: 20_000 }),
  ];
}

let cached: SpeechToText | null | undefined;

/** null — STT не настроен (нет ключа), бот попросит написать текстом. */
export function getSpeechToText(): SpeechToText | null {
  if (cached === undefined) {
    const env = serverEnv();
    const chain = buildSttChain(env.SPEKO_API_KEY, env.KOTIB_API_KEY);
    // Бюджет: STT ≤ ~32 с + LLM ≤ 25 с укладываются в maxDuration = 60 функции webhook.
    cached = chain.length ? new FallbackStt(chain, undefined, { startBudgetMs: 32_000 }) : null;
  }
  return cached;
}
