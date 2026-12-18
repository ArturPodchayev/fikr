import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { LLM_TIMEOUT_MS, type LlmBackend, type LlmImageRequest, type LlmRequest } from "./types";

const MODELS: Record<LlmRequest["tier"], string> = {
  fast: "claude-haiku-5-5",
  writer: "claude-sonnet-5-5",
};

export class AnthropicBackend implements LlmBackend {
  readonly name = "anthropic" as const;
  private readonly client: Anthropic;

  constructor(apiKey: string) {
    this.client = new Anthropic({ apiKey, timeout: LLM_TIMEOUT_MS, maxRetries: 1 });
  }

  async complete(req: LlmRequest & { json: boolean }): Promise<string | null> {
    const system: Anthropic.Beta.BetaTextBlockParam[] = [{ type: "text", text: req.system }];
    // Справочник стабилен между запросами — кэшируем его.
    if (req.context) {
      system.push({ type: "text", text: req.context, cache_control: { type: "ephemeral" } });
    }
    const response = await this.client.beta.messages.create({
      model: MODELS[req.tier],
      max_tokens: req.maxTokens ?? 2000,
      system,
      messages: [{ role: "user", content: req.user }],
      output_config: { effort: req.tier === "fast" ? "low" : "medium" },
      // Sonnet 5.5: при отказе классификатора — серверный фолбэк на другую модель.
      ...(req.tier === "writer"
        ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }
        : {}),
    });
    if (response.stop_reason === "refusal") return null;
    const text = response.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    return text || null;
  }

  /** Скриншот → текст (Haiku видит картинки). */
  async completeImage(req: LlmImageRequest): Promise<string | null> {
    const response = await this.client.beta.messages.create({
      model: MODELS.fast,
      max_tokens: req.maxTokens ?? 1500,
      system: req.system,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: { type: "base64", media_type: req.mimeType, data: Buffer.from(req.image).toString("base64") },
            },
            { type: "text", text: req.prompt },
          ],
        },
      ],
      output_config: { effort: "low" },
    });
    if (response.stop_reason === "refusal") return null;
    const text = response.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    return text || null;
  }
}
