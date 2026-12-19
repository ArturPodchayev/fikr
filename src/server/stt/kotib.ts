import { SttError, type SpeechToText, type Transcript, type TranscribeInput } from "./types";

/**
 * Kotib AI (platform.kotib.ai) — распознавание узбекской и русской речи.
 * POST /v1/audio/transcriptions, multipart: file, model, language, keyterms[].
 * Аудио не храним и не логируем, текст ответа в лог не пишем.
 */

export const KOTIB_URL = "https://api-platform.kotib.ai/v1/audio/transcriptions";
export const KOTIB_MODEL = "kotib-stt";
/** Ограничения Kotib: до 5 минут и 25 МБ на файл. */
export const KOTIB_MAX_SECONDS = 5 * 60;
export const KOTIB_MAX_BYTES = 25 * 1024 * 1024;
/** Не больше 50 слов, каждое до 50 символов. */
export const KOTIB_MAX_KEYTERMS = 50;
const KOTIB_KEYTERM_MAX_LENGTH = 50;

/** Коды, после которых есть смысл идти к следующему распознавателю. */
export function isRetryable(status: number): boolean {
  return status === 402 || status === 429 || status === 502 || status === 503 || status >= 500;
}

export interface KotibOptions {
  apiKey: string;
  timeoutMs?: number;
  model?: string;
  fetchImpl?: typeof fetch;
  log?: (line: string) => void;
}

export class KotibStt implements SpeechToText {
  readonly name = "kotib";

  constructor(private readonly opts: KotibOptions) {}

  async transcribe(input: TranscribeInput): Promise<Transcript> {
    const model = this.opts.model ?? KOTIB_MODEL;
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(input.audio)], { type: input.contentType }), fileName(input.contentType));
    form.append("model", model);
    // Язык передаём, только если пользователь его выбрал: иначе Kotib определит сам.
    if (input.languageHint) form.append("language", input.languageHint);
    form.append("response_format", "json");
    for (const term of keytermsFor(input.keyterms)) form.append("keyterms[]", term);

    const started = Date.now();
    const doFetch = this.opts.fetchImpl ?? fetch;
    let res: Response;
    try {
      res = await doFetch(KOTIB_URL, {
        method: "POST",
        headers: { authorization: `Bearer ${this.opts.apiKey}` },
        body: form,
        signal: AbortSignal.timeout(this.opts.timeoutMs ?? 30_000),
        cache: "no-store",
      });
    } catch (error) {
      this.log(`[stt:kotib] bytes=${input.audio.length} ms=${Date.now() - started} error=timeout_or_network`);
      throw new SttError(this.name, `request failed: ${String(error)}`);
    }

    this.log(`[stt:kotib] bytes=${input.audio.length} ms=${Date.now() - started} status=${res.status}`);
    if (!res.ok) throw new SttError(this.name, `http ${res.status}`, res.status);

    let text: unknown;
    try {
      ({ text } = (await res.json()) as { text?: unknown });
    } catch {
      throw new SttError(this.name, "bad json", res.status);
    }
    if (typeof text !== "string" || !text.trim()) throw new SttError(this.name, "empty text", res.status);
    // Kotib не сообщает уверенность — null, фолбэк по ней не срабатывает.
    return { text: text.trim(), provider: "kotib", model, confidence: null };
  }

  private log(line: string): void {
    (this.opts.log ?? ((l: string) => console.info(l)))(line);
  }
}

function fileName(contentType: string): string {
  if (contentType.includes("mp4") || contentType.includes("m4a")) return "audio.m4a";
  if (contentType.includes("mpeg")) return "audio.mp3";
  if (contentType.includes("wav")) return "audio.wav";
  return "audio.ogg";
}

/** Чистит и обрезает подсказки под требования Kotib. */
export function keytermsFor(terms: string[] | undefined): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of terms ?? []) {
    const term = raw.trim().slice(0, KOTIB_KEYTERM_MAX_LENGTH);
    const key = term.toLowerCase();
    if (!term || seen.has(key)) continue;
    seen.add(key);
    out.push(term);
    if (out.length === KOTIB_MAX_KEYTERMS) break;
  }
  return out;
}
