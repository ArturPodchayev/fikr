import { randomUUID } from "node:crypto";
import { SttError, type SpeechToText, type Transcript, type TranscribeInput } from "./types";

/**
 * Speko — шлюз к STT-провайдерам (docs.speko.ai).
 *  (A) POST https://api.speko.dev/v1/transcribe — сырые байты, синхронно.
 *  (B) POST https://router.speko.dev/v1/stt/transcriptions/jobs — multipart, OGG/Opus
 *      принимается гарантированно, результат забираем опросом.
 */

const ONE_SHOT_URL = "https://api.speko.dev/v1/transcribe";
const ROUTER_URL = "https://router.speko.dev/v1/stt/transcriptions/jobs";

interface SpekoDone {
  text?: string;
  provider?: string;
  model?: string;
  confidence?: number | null;
}

/**
 * Разбирает ответ /v1/transcribe: по OpenAPI это text/event-stream
 * (события meta / transcript / done / error), в гайде — обычный JSON.
 * Поддерживаем оба варианта.
 */
export function parseTranscribeResponse(body: string, contentType: string): SpekoDone {
  if (!contentType.includes("text/event-stream")) {
    return JSON.parse(body) as SpekoDone;
  }
  let done: SpekoDone | undefined;
  let lastTranscript = "";
  for (const block of body.split(/\r?\n\r?\n/)) {
    let event = "message";
    const data: string[] = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
    }
    if (!data.length) continue;
    const payload = data.join("\n");
    if (event === "error") {
      throw new Error(`speko stream error: ${payload}`);
    }
    if (event === "done") done = JSON.parse(payload) as SpekoDone;
    if (event === "transcript") {
      try {
        const parsed = JSON.parse(payload) as { text?: string };
        if (parsed.text) lastTranscript = parsed.text;
      } catch {
        lastTranscript = payload;
      }
    }
  }
  return done ?? { text: lastTranscript, confidence: null };
}

export interface SpekoOneShotOptions {
  apiKey: string;
  /** Закрепить провайдера, напр. "elevenlabs" или "openai". Без него Speko выбирает сам. */
  pinProvider?: string;
  /** Просить провайдера определить язык самому (смешанная uz/ru речь). */
  autoLanguage?: boolean;
  timeoutMs?: number;
}

export class SpekoOneShotStt implements SpeechToText {
  readonly name: string;

  constructor(private readonly opts: SpekoOneShotOptions) {
    this.name = [
      "speko",
      opts.pinProvider ?? "auto-route",
      opts.autoLanguage ? "auto-lang" : null,
    ]
      .filter(Boolean)
      .join(":");
  }

  async transcribe(input: TranscribeInput): Promise<Transcript> {
    const headers: Record<string, string> = {
      authorization: `Bearer ${this.opts.apiKey}`,
      "content-type": input.contentType,
      "x-speko-intent": JSON.stringify({
        language: input.languageHint,
        optimizeFor: "accuracy",
      }),
    };
    if (this.opts.pinProvider) {
      headers["x-speko-constraints"] = JSON.stringify({
        allowedProviders: { stt: [this.opts.pinProvider] },
      });
    }
    if (this.opts.autoLanguage) {
      headers["x-speko-stt-options"] = JSON.stringify({ language: "auto" });
    }

    const res = await fetch(ONE_SHOT_URL, {
      method: "POST",
      headers,
      body: Buffer.from(input.audio),
      signal: AbortSignal.timeout(this.opts.timeoutMs ?? 30_000),
    });
    const body = await res.text();
    if (!res.ok) {
      throw new SttError(this.name, body.slice(0, 300), res.status);
    }

    let done: SpekoDone;
    try {
      done = parseTranscribeResponse(body, res.headers.get("content-type") ?? "");
    } catch (error) {
      throw new SttError(this.name, String(error));
    }
    return {
      text: (done.text ?? "").trim(),
      provider: done.provider ? `speko:${done.provider}` : this.name,
      model: done.model,
      confidence: done.confidence ?? null,
    };
  }
}

interface RouterJob {
  job_id: string;
  status: "queued" | "transcribing" | "delivering" | "completed" | "failed";
  result?: { text?: string; route?: { provider?: string; model?: string } };
  error?: unknown;
}

export class SpekoRouterJobsStt implements SpeechToText {
  readonly name = "speko-router-jobs";

  constructor(
    private readonly apiKey: string,
    private readonly opts: { timeoutMs?: number; pollMs?: number } = {},
  ) {}

  async transcribe(input: TranscribeInput): Promise<Transcript> {
    const form = new FormData();
    // Порядок частей важен: сначала request, затем audio.
    form.append(
      "request",
      new Blob([JSON.stringify({ language: input.languageHint })], {
        type: "application/json",
      }),
    );
    form.append(
      "audio",
      new Blob([Buffer.from(input.audio)], { type: input.contentType }),
      "voice.ogg",
    );

    const auth = { authorization: `Bearer ${this.apiKey}` };
    const created = await fetch(ROUTER_URL, {
      method: "POST",
      headers: { ...auth, "idempotency-key": randomUUID() },
      body: form,
    });
    if (!created.ok) {
      throw new SttError(this.name, (await created.text()).slice(0, 300), created.status);
    }
    let job = (await created.json()) as RouterJob;

    const deadline = Date.now() + (this.opts.timeoutMs ?? 40_000);
    while (job.status !== "completed") {
      if (job.status === "failed") {
        throw new SttError(this.name, `job failed: ${JSON.stringify(job.error)}`);
      }
      if (Date.now() > deadline) throw new SttError(this.name, "job timeout");
      await new Promise((r) => setTimeout(r, this.opts.pollMs ?? 1000));
      const res = await fetch(`${ROUTER_URL}/${job.job_id}`, { headers: auth });
      if (!res.ok) {
        throw new SttError(this.name, (await res.text()).slice(0, 300), res.status);
      }
      job = (await res.json()) as RouterJob;
    }

    return {
      text: (job.result?.text ?? "").trim(),
      provider: job.result?.route?.provider
        ? `speko-router:${job.result.route.provider}`
        : this.name,
      model: job.result?.route?.model,
      confidence: null,
    };
  }
}
