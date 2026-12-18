import "server-only";
import { LLM_TIMEOUT_MS, type LlmBackend, type LlmRequest } from "./types";

/**
 * Speko: POST /v1/complete (свой формат, не OpenAI). Ответ — SSE
 * (meta / delta / done / error), финальный текст в `done.text`.
 * JSON mode в доке нет — JSON просим промптом и валидируем zod.
 */
export class SpekoLlmBackend implements LlmBackend {
  readonly name = "speko" as const;

  constructor(
    private readonly apiKey: string,
    private readonly baseUrl = "https://api.speko.dev",
  ) {}

  async complete(req: LlmRequest & { json: boolean }): Promise<string | null> {
    const system = req.context ? `${req.system}\n\n${req.context}` : req.system;
    const response = await fetch(`${this.baseUrl}/v1/complete`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
        Accept: "text/event-stream, application/json",
      },
      body: JSON.stringify({
        systemPrompt: system,
        messages: [{ role: "user", content: req.user }],
        intent: {
          language: req.lang ?? "ru",
          optimizeFor: req.tier === "fast" ? "latency" : "accuracy",
        },
        maxTokens: req.maxTokens ?? 2000,
        temperature: req.tier === "fast" ? 0 : 0.7,
      }),
      signal: AbortSignal.timeout(LLM_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`speko ${response.status}: ${(await response.text()).slice(0, 300)}`);
    }
    return parseSpekoCompletion(await response.text());
  }
}

function textOf(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  for (const key of ["text", "delta", "content"]) {
    if (typeof d[key] === "string") return d[key] as string;
  }
  return null;
}

/** Разбирает SSE-поток или обычный JSON ответа /v1/complete. */
export function parseSpekoCompletion(body: string): string | null {
  const trimmed = body.trim();
  if (trimmed.startsWith("{")) {
    try {
      return textOf(JSON.parse(trimmed))?.trim() || null;
    } catch {
      return null;
    }
  }

  let deltas = "";
  let final: string | null = null;
  for (const block of trimmed.split(/\r?\n\r?\n/)) {
    let event = "message";
    const dataLines: string[] = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
    }
    if (!dataLines.length) continue;
    let data: unknown;
    try {
      data = JSON.parse(dataLines.join("\n"));
    } catch {
      continue;
    }
    const type = (data as { type?: string })?.type ?? event;
    if (type === "error") throw new Error(`speko stream error: ${JSON.stringify(data).slice(0, 300)}`);
    if (type === "delta") deltas += textOf(data) ?? "";
    if (type === "done") final = textOf(data);
  }
  return (final ?? deltas).trim() || null;
}
