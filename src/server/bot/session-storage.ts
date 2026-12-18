import "server-only";
import { eq, sql } from "drizzle-orm";
import type { StorageAdapter } from "grammy";
import { getDb, schema } from "@/server/db";

/** Адаптер сессий grammY поверх таблицы bot_sessions. */
export class PostgresSessionStorage<T> implements StorageAdapter<T> {
  async read(key: string): Promise<T | undefined> {
    const [row] = await getDb()
      .select({ value: schema.botSessions.value })
      .from(schema.botSessions)
      .where(eq(schema.botSessions.key, key))
      .limit(1);
    return row ? (row.value as T) : undefined;
  }

  async write(key: string, value: T): Promise<void> {
    await getDb()
      .insert(schema.botSessions)
      .values({ key, value })
      .onConflictDoUpdate({
        target: schema.botSessions.key,
        set: { value, updatedAt: sql`now()` },
      });
  }

  async delete(key: string): Promise<void> {
    await getDb()
      .delete(schema.botSessions)
      .where(eq(schema.botSessions.key, key));
  }
}
