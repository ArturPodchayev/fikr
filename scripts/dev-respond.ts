/**
 * Ответ компании на жалобу до появления кабинета — для проверки уведомлений в боте.
 *   npm run dev:respond -- <номер жалобы> "Текст ответа" [--private]
 */
import { config } from "dotenv";

config({ path: ".env.local" });

async function main() {
  const args = process.argv.slice(2);
  const isPrivate = args.includes("--private");
  const [numberArg, text] = args.filter((a) => a !== "--private");
  if (!numberArg || !text) throw new Error('Использование: <номер> "текст" [--private]');

  const { eq } = await import("drizzle-orm");
  const { getDb, schema } = await import("../src/server/db/index");
  const { postCompanyResponse } = await import("../src/server/complaints/respond");
  const db = getDb();

  const [complaint] = await db
    .select({ id: schema.complaints.id, companyId: schema.complaints.companyId })
    .from(schema.complaints)
    .where(eq(schema.complaints.number, Number(numberArg)));
  if (!complaint) throw new Error(`Жалоба #${numberArg} не найдена`);

  const [member] = await db
    .select({ id: schema.businessMembers.id })
    .from(schema.businessMembers)
    .where(eq(schema.businessMembers.companyId, complaint.companyId))
    .limit(1);
  if (!member) throw new Error("У компании нет сотрудников: npm run member:create -- <slug> <email>");

  const { messageId } = await postCompanyResponse({
    complaintId: complaint.id,
    memberId: member.id,
    body: text,
    visibility: isPrivate ? "private" : "public",
  });
  console.log(`Ответ ${messageId} опубликован, автор уведомлён.`);
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
