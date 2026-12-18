/**
 * Создаёт сотрудника компании для кабинета и (опционально) привязывает Telegram-чат для алертов.
 *   npm run member:create -- <company-slug> <email> [telegram-chat-id]
 * Пароль печатается один раз — передайте его сотруднику.
 */
import { config } from "dotenv";

config({ path: ".env.local" });

async function main() {
  const [slug, email, chatId] = process.argv.slice(2);
  if (!slug || !email) throw new Error("Использование: <company-slug> <email> [telegram-chat-id]");

  const { eq, sql } = await import("drizzle-orm");
  const { getDb, schema } = await import("../src/server/db/index");
  const { generatePassword, hashPassword } = await import("../src/server/auth/password");
  const db = getDb();

  const [company] = await db
    .select({ id: schema.companies.id, name: schema.companies.name })
    .from(schema.companies)
    .where(eq(schema.companies.slug, slug));
  if (!company) throw new Error(`Компания ${slug} не найдена`);

  const password = generatePassword();
  const [member] = await db
    .insert(schema.businessMembers)
    .values({
      companyId: company.id,
      email: email.toLowerCase(),
      passwordHash: await hashPassword(password),
      role: "owner",
      telegramChatId: chatId ? Number(chatId) : null,
    })
    .onConflictDoUpdate({
      target: schema.businessMembers.email,
      set: {
        companyId: company.id,
        passwordHash: await hashPassword(password),
        telegramChatId: chatId ? Number(chatId) : sql`${schema.businessMembers.telegramChatId}`,
      },
    })
    .returning({ id: schema.businessMembers.id });

  await db
    .update(schema.companies)
    .set({ claimedAt: sql`coalesce(${schema.companies.claimedAt}, now())` })
    .where(eq(schema.companies.id, company.id));

  console.log(`${company.name}: ${email} (member ${member.id})`);
  console.log(`Пароль (показывается один раз): ${password}`);
  if (chatId) console.log(`Алерты → Telegram chat ${chatId}`);
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
