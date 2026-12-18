import "server-only";
import { LLM_TIMEOUT_MS, type LlmBackend, type LlmRequest } from "./types";

interface ChatCompletion {
  choices?: { message?: { content?: string | null }; finish_reason?: string }[];
}

/** DeepSeek через OpenAI-совместимый /chat/completions. */
export class DeepSeekBackend implements LlmBackend {
  readonly name = "deepseek" as const;

  constructor(
    private readonly apiKey: string,
    private readonly baseUrl: string,
    private readonly models: Record<LlmRequest["tier"], string>,
  ) {}

  async complete(req: LlmRequest & { json: boolean }): Promise<string | null> {
    const system = req.context ? `${req.system}\n\n${req.context}` : req.system;
    const response = await fetch(`${this.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: this.models[req.tier],
        messages: [
          { role: "system", content: system },
          { role: "user", content: req.user },
        ],
        max_tokens: req.maxTokens ?? 2000,
        temperature: req.tier === "fast" ? 0 : 0.7,
        stream: false,
        ...(req.json ? { response_format: { type: "json_object" } } : {}),
      }),
      signal: AbortSignal.timeout(LLM_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`deepseek ${response.status}: ${(await response.text()).slice(0, 300)}`);
    }
    const data = (await response.json()) as ChatCompletion;
    const choice = data.choices?.[0];
    if (choice?.finish_reason === "content_filter") return null;
    return choice?.message?.content?.trim() || null;
  }
}
