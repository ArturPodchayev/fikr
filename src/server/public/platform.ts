import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/server/db";

export interface PlatformStats {
  users: number;
  /** Пользователи с номером +998, подтверждённым Telegram (контакт в боте или OIDC). */
  phoneVerifiedUz: number;
  ableVerified: number;
  complaints: number;
  answered: number;
  resolved: number;
}

/**
 * Публичная /stats: только агрегаты по нашим пользователям.
 * Исключены демо и переносы из открытых источников (source_name): там автора у нас нет.
 */
export async function getPlatformStats(): Promise<PlatformStats> {
  const { rows } = await getDb().execute<Record<keyof PlatformStats, number>>(sql`
    select
      (select count(*)::int from users where not is_demo) as "users",
      (select count(distinct v.user_id)::int
         from identity_verifications v join users u on u.id = v.user_id
        where not u.is_demo
          and v.provider in ('telegram_phone', 'telegram_oidc')
          and v.subject like '+998%') as "phoneVerifiedUz",
      (select count(*)::int from users where not is_demo and trust_level = 'able') as "ableVerified",
      (select count(*)::int from complaints where not is_demo and source_name is null and hidden_at is null) as "complaints",
      (select count(*)::int from complaints
        where not is_demo and source_name is null and hidden_at is null and first_response_at is not null) as "answered",
      (select count(*)::int from complaints
        where not is_demo and source_name is null and hidden_at is null and status = 'resolved') as "resolved"
  `);
  return rows[0]!;
}
