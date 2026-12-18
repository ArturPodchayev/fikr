/**
 * Дамп прод-базы (схемы public и drizzle) в backups/ — папка в .gitignore.
 *   npm run db:backup
 * Нужен pg_dump не старше сервера (Supabase — Postgres 17): из PATH, из PG_DUMP
 * или из C:\Program Files\PostgreSQL\<версия>\bin. Подключение — DIRECT_URL (не pooler).
 */
import { config } from "dotenv";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

config({ path: ".env.local", quiet: true });

function findPgDump(): string {
  if (process.env.PG_DUMP) return process.env.PG_DUMP;
  const probe = spawnSync("pg_dump", ["--version"], { encoding: "utf8" });
  if (probe.status === 0) return "pg_dump";
  const root = "C:/Program Files/PostgreSQL";
  if (existsSync(root)) {
    const versions = readdirSync(root).filter((v) => /^\d+$/.test(v)).sort((a, b) => Number(b) - Number(a));
    for (const v of versions) {
      const exe = join(root, v, "bin", "pg_dump.exe");
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error("pg_dump не найден: установите PostgreSQL client 17+ или задайте PG_DUMP");
}

function main() {
  const url = process.env.DIRECT_URL;
  if (!url) throw new Error("DIRECT_URL не задан в .env.local");
  const pgDump = findPgDump();
  mkdirSync("backups", { recursive: true });
  const stamp = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19);
  const file = join("backups", `fikr-${stamp}.dump`);

  // Пароль не светим в аргументах процесса: URL без пароля + PGPASSWORD.
  const parsed = new URL(url);
  const password = decodeURIComponent(parsed.password);
  parsed.password = "";
  const result = spawnSync(
    pgDump,
    [
      "--format=custom",
      "--no-owner",
      "--no-privileges",
      "--schema=public",
      "--schema=drizzle",
      `--file=${file}`,
      `--dbname=${parsed.toString()}`,
    ],
    { stdio: ["ignore", "inherit", "inherit"], env: { ...process.env, PGPASSWORD: password } },
  );
  if (result.status !== 0) throw new Error(`pg_dump завершился с кодом ${result.status}`);
  const kb = Math.round(statSync(file).size / 1024);
  console.log(`Готово: ${file} (${kb} КБ). Восстановление: pg_restore --no-owner -d <url> ${file}`);
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
