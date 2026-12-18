import "server-only";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { requireEnv, serverEnv } from "@/env";
import * as schema from "./schema";

export type Db = PostgresJsDatabase<typeof schema>;

// Кэш на globalThis, чтобы HMR в dev не плодил подключения.
const globalForDb = globalThis as unknown as { fikrDb?: Db };

export function isDbConfigured(): boolean {
  return Boolean(serverEnv().DATABASE_URL);
}

export function getDb(): Db {
  if (!globalForDb.fikrDb) {
    // prepare: false — обязательно для Supabase transaction pooler (pgbouncer).
    const client = postgres(requireEnv("DATABASE_URL"), {
      prepare: false,
      max: 1,
    });
    globalForDb.fikrDb = drizzle(client, { schema });
  }
  return globalForDb.fikrDb;
}

export { schema };
