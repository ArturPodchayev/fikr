import "server-only";
import { eq } from "drizzle-orm";
import { track } from "@/server/analytics";
import { sessionSecret } from "@/server/auth/secret";
import { verifyBindToken } from "@/server/auth/tokens";
import { getDb, schema } from "@/server/db";
import type { BotContext } from "../context";

export const BIND_PREFIX = "bind_";

/**
 * `/start bind_<token>` из настроек кабинета: привязывает этот чат к сотруднику
 * компании, чтобы бот слал туда алерты о всплесках. Токен подписан секретом сессий.
 */
export async function handleBindStart(ctx: BotContext, payload: string): Promise<void> {
  const memberId = verifyBindToken(payload.slice(BIND_PREFIX.length), sessionSecret());
  const chatId = ctx.chat?.id;
  if (!memberId || chatId === undefined) {
    await ctx.reply(ctx.t("bind.invalid"));
    return;
  }

  const db = getDb();
  const [member] = await db
    .update(schema.businessMembers)
    .set({ telegramChatId: chatId })
    .where(eq(schema.businessMembers.id, memberId))
    .returning({ companyId: schema.businessMembers.companyId });
  if (!member) {
    await ctx.reply(ctx.t("bind.invalid"));
    return;
  }
  const [company] = await db
    .select({ name: schema.companies.name })
    .from(schema.companies)
    .where(eq(schema.companies.id, member.companyId));

  await track({
    name: "member_telegram_bound",
    anonId: `member:${memberId}`,
    source: "bot",
    props: { company_id: member.companyId },
  });
  await ctx.reply(ctx.t("bind.ok", { company: company?.name ?? "" }));
}
