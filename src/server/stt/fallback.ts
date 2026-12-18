import { SttError, type SpeechToText, type Transcript, type TranscribeInput } from "./types";

/** Ниже этой уверенности результат считаем плохим и пробуем следующий распознаватель. */
export const MIN_CONFIDENCE = 0.45;

export function isAcceptable(t: Transcript): boolean {
  if (t.text.replace(/[\s.,!?…-]/g, "").length < 2) return false;
  return t.confidence === null || t.confidence >= MIN_CONFIDENCE;
}

/**
 * Пробует распознаватели по очереди: ошибка, пустой текст или низкая
 * уверенность — переход к следующему. Если хороших нет, возвращает
 * лучший из неидеальных, чтобы пользователь мог поправить текст сам.
 */
export class FallbackStt implements SpeechToText {
  readonly name: string;

  constructor(
    private readonly chain: SpeechToText[],
    private readonly log: (msg: string) => void = (m) => console.warn(m),
  ) {
    this.name = `fallback(${chain.map((s) => s.name).join(" → ")})`;
  }

  async transcribe(input: TranscribeInput): Promise<Transcript> {
    const weak: Transcript[] = [];
    const errors: string[] = [];

    for (const stt of this.chain) {
      try {
        const result = await stt.transcribe(input);
        if (isAcceptable(result)) return result;
        weak.push(result);
        this.log(`[stt] ${stt.name}: weak result (confidence=${result.confidence})`);
      } catch (error) {
        errors.push(String(error));
        this.log(`[stt] ${stt.name} failed: ${String(error)}`);
      }
    }

    const best = weak
      .filter((t) => t.text.trim().length > 0)
      .sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0))[0];
    if (best) return best;
    throw new SttError(this.name, `all providers failed: ${errors.join(" | ")}`);
  }
}
