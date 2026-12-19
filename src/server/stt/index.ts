import "server-only";
import { serverEnv } from "@/env";
import { KotibStt } from "./kotib";
import type { SpeechToText } from "./types";

export * from "./types";

/**
 * Распознавание речи — Kotib AI, без фолбэков: узбекская речь его профиль,
 * а молча подменять провайдера мы не будем. Не вышло — просим написать текстом.
 * Другой провайдер добавляется сюда же, за интерфейсом SpeechToText.
 */
export function buildSttChain(kotibKey: string | undefined): SpeechToText[] {
  return kotibKey ? [new KotibStt({ apiKey: kotibKey, timeoutMs: 30_000 })] : [];
}

let cached: SpeechToText | null | undefined;

/** null — STT не настроен (нет ключа), бот и форма просят написать текстом. */
export function getSpeechToText(): SpeechToText | null {
  if (cached === undefined) {
    cached = buildSttChain(serverEnv().KOTIB_API_KEY)[0] ?? null;
  }
  return cached;
}
