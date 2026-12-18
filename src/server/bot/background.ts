import "server-only";
import { after } from "next/server";
import { replyWithRetry } from "./errors";
import type { BotContext, SessionData } from "./context";
import { PostgresSessionStorage } from "./session-storage";

const storage = new PostgresSessionStorage<SessionData>();

/**
 * Пока шёл фон, пользователь мог выбрать язык (/lang) — эта запись уже в базе.
 * Фон держит сессию со старта и не должен затирать ручной выбор старым значением.
 */
export function keepLanguageChoice(ours: SessionData, stored: SessionData | undefined): SessionData {
  if (ours.langManual || !stored?.langManual) return ours;
  return { ...ours, lang: stored.lang, langManual: true };
}

async function saveSession(ctx: BotContext, key: string): Promise<void> {
  const stored = await storage.read(key).catch(() => undefined);
  const merged = keepLanguageChoice(ctx.session, stored);
  if (merged !== ctx.session) {
    ctx.session.lang = merged.lang;
    ctx.session.langManual = true;
  }
  await storage.write(key, merged);
}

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
      if (key) await saveSession(ctx, key);
    } catch (error) {
      await replyWithRetry(ctx, `background ${label}`, error);
      if (key) await saveSession(ctx, key).catch(() => undefined);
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
