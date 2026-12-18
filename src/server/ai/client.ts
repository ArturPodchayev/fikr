import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { requireEnv, serverEnv } from "@/env";

/** Классификация: быстро и дёшево. */
export const CLASSIFY_MODEL = "claude-haiku-5-5";
/** Тексты для людей: обращение в ЦБ, черновики ответов. */
export const WRITER_MODEL = "claude-sonnet-5-5";

export function isAiConfigured(): boolean {
  return Boolean(serverEnv().ANTHROPIC_API_KEY);
}

let client: Anthropic | undefined;

export function getAnthropic(): Anthropic {
  client ??= new Anthropic({
    apiKey: requireEnv("ANTHROPIC_API_KEY"),
    // Бот ждёт ответа синхронно — не даём одному вызову съесть весь webhook.
    timeout: 25_000,
    maxRetries: 1,
  });
  return client;
}
