import "server-only";
import { after } from "next/server";
import { replyWithRetry } from "./errors";
import type { BotContext, SessionData } from "./context";
import { PostgresSessionStorage } from "./session-storage";

const storage = new PostgresSessionStorage<SessionData>();

/**
 * Тяжёлая работа (распознавание голоса, LLM) вне ответа Telegram.
 *
 * На webhook (Vercel) — через after(): Telegram сразу получает 200,
 * функция живёт до maxDuration и доделывает работу. grammY к этому моменту
 * уже сохранил сессию, поэтому изменения фона пишем в хранилище сами.
 * Вне запроса Next (long polling, npm run bot:dev) — выполняем сразу.
 */
export async function runInBackground(
  ctx: BotContext,
  label: string,
  task: () => Promise<void>,
): Promise<void> {
  const key = ctx.from ? `tg:${ctx.from.id}` : undefined;
  const job = async () => {
    const started = Date.now();
    try {
      await task();
      if (key) await storage.write(key, ctx.session);
    } catch (error) {
      await replyWithRetry(ctx, `background ${label}`, error);
      if (key) await storage.write(key, ctx.session).catch(() => undefined);
    } finally {
      console.info(`[bot ${ctx.requestId}] background ${label} took ${Date.now() - started} ms`);
    }
  };

  try {
    after(job);
  } catch {
    // after() вне запроса Next бросает — значит, это long polling.
    await job();
  }
}
