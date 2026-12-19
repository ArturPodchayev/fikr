/**
 * Ручная проверка Able ID в dev: создаёт сессию и печатает fullUrl.
 *   npm run able:check -- <pinfl> <DD.MM.YYYY> [uz|ru]
 * ПИНФЛ не печатаем и не логируем; нужен пользователь (возьмём последнего в БД).
 */
import { desc } from "drizzle-orm";
import { config } from "dotenv";

config({ path: ".env.local" });

async function main() {
  const [pinfl, birthDate, lang = "uz"] = process.argv.slice(2);
  if (!pinfl || !birthDate) {
    console.error("usage: npm run able:check -- <pinfl> <DD.MM.YYYY> [uz|ru]");
    process.exit(1);
  }

  const { ableConfig, startAbleCheck } = await import("@/server/identity/able-id");
  if (!ableConfig()) {
    console.error("Able ID выключен: нужны ABLEID_MODE=live, ABLEID_BASE_URL, ABLEID_PROJECT_ID, ABLEID_SECRET, SESSION_SECRET и https NEXT_PUBLIC_APP_URL");
    process.exit(1);
  }

  const { getDb, schema } = await import("@/server/db");
  const [user] = await getDb()
    .select({ id: schema.users.id })
    .from(schema.users)
    .orderBy(desc(schema.users.createdAt))
    .limit(1);
  if (!user) {
    console.error("в БД нет пользователей");
    process.exit(1);
  }

  const result = await startAbleCheck({
    userId: user.id,
    pinfl,
    birthDate,
    lang: lang === "ru" ? "ru" : "uz",
    channel: "web",
  });
  if (result.ok) {
    console.log("откройте для прохождения проверки:\n" + result.fullUrl);
  } else {
    console.error("старт не удался:", result.code);
    process.exit(1);
  }
}

main();
