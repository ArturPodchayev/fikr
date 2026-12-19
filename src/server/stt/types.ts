export interface TranscribeInput {
  audio: Uint8Array;
  /** MIME, напр. audio/ogg для голосовых Telegram */
  contentType: string;
  /** Подсказка языка; пусто — распознаватель определяет язык сам. */
  languageHint?: "uz" | "ru";
  /** Слова, которые важно распознать: названия компаний, платёжные системы. */
  keyterms?: string[];
}

export interface Transcript {
  text: string;
  /** Кто реально распознал: speko:elevenlabs, speko-router и т.п. */
  provider: string;
  model?: string;
  /** 0..1, если провайдер сообщает */
  confidence: number | null;
}

/** Любой STT за одним интерфейсом: Speko сейчас, другой провайдер — фолбэк. */
export interface SpeechToText {
  readonly name: string;
  transcribe(input: TranscribeInput): Promise<Transcript>;
}

export class SttError extends Error {
  constructor(
    readonly provider: string,
    message: string,
    readonly status?: number,
  ) {
    super(`[${provider}] ${message}`);
    this.name = "SttError";
  }
}
