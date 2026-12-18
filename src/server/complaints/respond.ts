import "server-only";
import { eq } from "drizzle-orm";
import { InlineKeyboard } from "grammy";
import { track } from "@/server/analytics";
import { encodeCallback } from "@/server/bot/callbacks";
import { botT, isBotLang } from "@/server/bot/i18n";
import { getDb, schema } from "@/server/db";
import { safeSend } from "@/server/notify/telegram";
import { ComplaintError } from "./errors";
import { karmaForFirstResponse } from "./karma";
import { addKarma } from "./resolution";

/**
 * Ответ компании (из кабинета). Публичный или в личку; первый ответ
 * останавливает таймер. Автору сразу приходит уведомление с кнопками
 * «Решено ✅ / Ещё нет ❌».
 */
export async function postCompanyResponse(input: {
  complaintId: string;
  memberId: string;
  body: string;
  visibility: "public" | "private";
  fromAiDraft?: boolean;
}): Promise<{ messageId: string }> {
  const db = getDb();
  const result = await db.transaction(async (tx) => {
    const [c] = await tx
      .select()
      .from(schema.complaints)
      .where(eq(schema.complaints.id, input.complaintId))
      .for("update");
    if (!c) throw new ComplaintError("not_found");

    const [member] = await tx
      .select({ companyId: schema.businessMembers.companyId })
      .from(schema.businessMembers)
      .where(eq(schema.businessMembers.id, input.memberId));
    // Отвечать может только сотрудник той компании, на которую жалоба.
    if (!member || member.companyId !== c.companyId) throw new ComplaintError("not_author");

    const [message] = await tx
      .insert(schema.messages)
      .values({
        complaintId: c.id,
        authorType: "company",
        memberId: input.memberId,
        body: input.body,
        visibility: input.visibility,
        fromAiDraft: input.fromAiDraft ?? false,
      })
      .returning({ id: schema.messages.id });

    const now = new Date();
    const isFirst = !c.firstResponseAt;
    await tx
      .update(schema.complaints)
      .set({
        firstResponseAt: c.firstResponseAt ?? now,
        // Ответ не закрывает жалобу: закрыть может только автор.
        status: c.status === "resolved" ? c.status : "answered",
        updatedAt: now,
      })
      .where(eq(schema.complaints.id, c.id));

    if (isFirst) {
      await addKarma(tx, c.companyId, karmaForFirstResponse(c.createdAt, now), "fast_first_response", c.id);
    }
    return { messageId: message.id, complaint: c, isFirst };
  });

  await track({
    name: "response_posted",
    anonId: `member:${input.memberId}`,
    source: "web",
    props: {
      complaint_id: input.complaintId,
      company_id: result.complaint.companyId,
      visibility: input.visibility,
      from_ai_draft: input.fromAiDraft ?? false,
      is_first: result.isFirst,
      minutes_to_response: result.isFirst
        ? Math.round((Date.now() - result.complaint.createdAt.getTime()) / 60_000)
        : null,
    },
  });

  await notifyAuthorOfResponse(result.messageId).catch((error) =>
    console.error("[respond] author notification failed", error),
  );
  return { messageId: result.messageId };
}

/** Уведомляет автора в Telegram: текст ответа + «Решено ✅ / Ещё нет ❌». */
export async function notifyAuthorOfResponse(messageId: string): Promise<boolean> {
  const [row] = await getDb()
    .select({
      message: schema.messages,
      number: schema.complaints.number,
      complaintId: schema.complaints.id,
      companyName: schema.companies.name,
      telegramId: schema.users.telegramId,
      lang: schema.users.lang,
    })
    .from(schema.messages)
    .innerJoin(schema.complaints, eq(schema.messages.complaintId, schema.complaints.id))
    .innerJoin(schema.companies, eq(schema.complaints.companyId, schema.companies.id))
    .innerJoin(schema.users, eq(schema.complaints.authorId, schema.users.id))
    .where(eq(schema.messages.id, messageId));
  if (!row?.telegramId) return false;

  const lang = isBotLang(row.lang) ? row.lang : "uz";
  const t = botT(lang);
  const body =
    row.message.visibility === "private"
      ? `${row.message.body}\n\n${t("response.privateNote")}`
      : row.message.body;
  const keyboard = new InlineKeyboard()
    .text(t("btn.resolved"), encodeCallback({ kind: "resolve", complaintId: row.complaintId, resolved: true }))
    .text(t("btn.notResolved"), encodeCallback({ kind: "resolve", complaintId: row.complaintId, resolved: false }));

  return safeSend(
    row.telegramId,
    t("response.notify", { company: row.companyName, number: row.number, text: body }),
    keyboard,
  );
}
