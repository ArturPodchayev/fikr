import "server-only";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { requireEnv, serverEnv } from "@/env";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;

// Один пул на процесс; globalThis — чтобы HMR в dev не плодил подключения.
const globalForDb = globalThis as unknown as { fikrDb?: Db };

export function isDbConfigured(): boolean {
  return Boolean(serverEnv().DATABASE_URL);
}

/**
 * Драйвер — node-postgres, не postgres.js: postgres.js дописывает запрос
 * в сокет через setImmediate, а Next 16 подменяет setImmediate во время
 * рендера (fast-set-immediate). Хвост запроса терялся, Postgres ждал его
 * в ClientRead, и все запросы процесса зависали. pg пишет в сокет сразу.
 *
 * DATABASE_URL — Supabase transaction pooler (6543): pg использует
 * безымянные statements, это совместимо с pgbouncer. DIRECT_URL — только миграции.
 */
export function getDb(): Db {
  if (!globalForDb.fikrDb) {
    const pool = new Pool({
      connectionString: requireEnv("DATABASE_URL"),
      // TLS до пулера; цепочку Supabase CA в системном хранилище не проверяем.
      ssl: { rejectUnauthorized: false },
      max: 10,
      // Пулер молча рвёт простаивающие соединения — отпускаем их сами.
      idleTimeoutMillis: 20_000,
      connectionTimeoutMillis: 10_000,
      // Запрос не должен висеть дольше функции Vercel.
      query_timeout: 30_000,
    });
    pool.on("error", (error) => console.error("[db] idle client error", error));
    globalForDb.fikrDb = drizzle(pool, { schema });
  }
  return globalForDb.fikrDb;
}

export { schema };
