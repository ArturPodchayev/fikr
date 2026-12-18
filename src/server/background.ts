import "server-only";
import { after } from "next/server";

/**
 * Работа после ответа (LLM, рассылки), чтобы не задерживать пользователя.
 * В запросе Next — after(); вне его (long polling, скрипты) — в фоне без ожидания.
 */
export function runAfterResponse(label: string, job: () => Promise<unknown>): void {
  const safe = async () => {
    try {
      await job();
    } catch (error) {
      console.error(`[background] ${label} failed`, error);
    }
  };
  try {
    after(safe);
  } catch {
    void safe();
  }
}
