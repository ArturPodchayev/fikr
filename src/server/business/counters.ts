import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/server/db";

/** Сколько компаний в справочнике: цифра для лендинга, без демо. */
export async function countCompanies(): Promise<number> {
  const { rows } = await getDb().execute<{ n: number }>(
    sql`select count(*)::int as n from companies`,
  );
  return rows[0]?.n ?? 0;
}
