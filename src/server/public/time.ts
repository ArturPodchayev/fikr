import "server-only";
import { connection } from "next/server";

/**
 * Время запроса для таймеров. `connection()` делает вызывающий компонент динамическим:
 * без него Next.js с cacheComponents пытается пререндерить текущее время в статику.
 */
export async function requestNow(): Promise<number> {
  await connection();
  return Date.now();
}
