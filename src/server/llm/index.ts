import "server-only";
import { serverEnv, type ServerEnv } from "@/env";
import { AnthropicBackend } from "./anthropic";
import { DeepSeekBackend } from "./deepseek";
import { jsonInstruction, parseJsonOutput } from "./json";
import { SpekoLlmBackend } from "./speko";
import type { LlmBackend, LlmProvider, LlmProviderName } from "./types";

export type { LlmImageRequest, LlmProvider, LlmProviderName, LlmRequest, LlmTier } from "./types";

const ORDER: LlmProviderName[] = ["deepseek", "anthropic", "speko"];

/**
 * Какой провайдер использовать: LLM_PROVIDER, иначе первый с ключом.
 * null — LLM выключен, фичи работают на эвристиках и шаблонах.
 */
export function selectProvider(env: ServerEnv): LlmProviderName | null {
  const keyed: Record<LlmProviderName, boolean> = {
    deepseek: Boolean(env.DEEPSEEK_API_KEY),
    anthropic: Boolean(env.ANTHROPIC_API_KEY),
    speko: Boolean(env.SPEKO_API_KEY),
  };
  if (env.LLM_PROVIDER === "none") return null;
  if (env.LLM_PROVIDER) return keyed[env.LLM_PROVIDER] ? env.LLM_PROVIDER : null;
  return ORDER.find((name) => keyed[name]) ?? null;
}

function createBackend(name: LlmProviderName, env: ServerEnv): LlmBackend {
  switch (name) {
    case "deepseek":
      return new DeepSeekBackend(env.DEEPSEEK_API_KEY!, env.DEEPSEEK_BASE_URL ?? "https://api.deepseek.com", {
        fast: env.DEEPSEEK_MODEL_FAST ?? "deepseek-chat",
        writer: env.DEEPSEEK_MODEL_WRITER ?? "deepseek-chat",
      });
    case "anthropic":
      return new AnthropicBackend(env.ANTHROPIC_API_KEY!);
    case "speko":
      return new SpekoLlmBackend(env.SPEKO_API_KEY!);
  }
}

/** Ошибки сети/API превращаем в null: вызывающий уходит в фолбэк. */
export function wrapBackend(backend: LlmBackend): LlmProvider {
  const call = async (req: Parameters<LlmBackend["complete"]>[0]) => {
    try {
      return await backend.complete(req);
    } catch (error) {
      console.error(`[llm:${backend.name}] call failed`, error);
      return null;
    }
  };
  return {
    name: backend.name,
    completeText: (req) => call({ ...req, json: false }),
    async completeJson(schema, req) {
      const raw = await call({
        ...req,
        system: `${req.system}\n\n${jsonInstruction(schema)}`,
        json: true,
      });
      return parseJsonOutput(schema, raw);
    },
    ...(backend.completeImage
      ? {
          async readImage(req) {
            try {
              return await backend.completeImage!(req);
            } catch (error) {
              console.error(`[llm:${backend.name}] image call failed`, error);
              return null;
            }
          },
        }
      : {}),
  };
}

let cached: { provider: LlmProvider | null } | undefined;

export function getLlm(): LlmProvider | null {
  if (!cached) {
    const env = serverEnv();
    const name = selectProvider(env);
    cached = { provider: name ? wrapBackend(createBackend(name, env)) : null };
  }
  return cached.provider;
}

export function isLlmConfigured(): boolean {
  return getLlm() !== null;
}
