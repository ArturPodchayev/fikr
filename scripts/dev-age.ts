/**
 * Сдвигает дату жалобы в прошлое — проверить «молчит 3 дня» без ожидания.
 *   npm run dev:age -- <номер жалобы> [дней=3]
 * Только для тестовых жалоб: меняет created_at и сбрасывает отметку о предложении обращения.
 */
import { config } from "dotenv";

config({ path: ".env.local" });

async function main() {
  const [numberArg, daysArg = "3"] = process.argv.slice(2);
  if (!numberArg) throw new Error("Использование: <номер> [дней]");
  const { eq, sql } = await import("drizzle-orm");
  const { getDb, schema } = await import("../src/server/db/index");

  const rows = await getDb()
    .update(schema.complaints)
    .set({
      createdAt: sql`now() - make_interval(days => ${Number(daysArg)}, hours => 1)`,
      appealOfferedAt: null,
    })
    .where(eq(schema.complaints.number, Number(numberArg)))
    .returning({ number: schema.complaints.number });
  console.log(rows.length ? `#${numberArg}: создана ${daysArg} дн. назад` : "не найдена");
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
