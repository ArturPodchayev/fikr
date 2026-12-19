/**
 * Создаёт сотрудника компании для кабинета и (опционально) привязывает Telegram-чат для алертов.
 *   npm run member:create -- <company-slug> <email> [telegram-chat-id]
 * Пароль печатается один раз и дописывается в data/cabinet-credentials.local.csv
 * (тот же файл, что у companies:import; он в .gitignore).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { config } from "dotenv";

config({ path: ".env.local" });

const CREDENTIALS = "data/cabinet-credentials.local.csv";
const HEAD = "slug,name,email,password";

/** Дописывает (или обновляет) строку компании в общем csv с запасными паролями. */
function saveCredentials(row: { slug: string; name: string; email: string; password: string }): void {
  const rows = new Map<string, string>();
  if (existsSync(CREDENTIALS)) {
    for (const line of readFileSync(CREDENTIALS, "utf8").split(/\r?\n/).slice(1)) {
      const slug = line.split(",")[0];
      if (slug) rows.set(slug, line);
    }
  }
  const clean = (value: string) => value.replace(/,/g, " ");
  rows.set(row.slug, [row.slug, clean(row.name), row.email, row.password].join(","));
  const csv = [HEAD, ...[...rows.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, line]) => line)];
  writeFileSync(CREDENTIALS, `${csv.join("\n")}\n`, "utf8");
}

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

  saveCredentials({ slug, name: company.name, email: email.toLowerCase(), password });

  console.log(`${company.name}: ${email} (member ${member.id})`);
  console.log(`Пароль (показывается один раз): ${password} → ${CREDENTIALS}`);
  if (chatId) console.log(`Алерты → Telegram chat ${chatId}`);
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
