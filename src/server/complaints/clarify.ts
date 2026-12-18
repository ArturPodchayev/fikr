import "server-only";
import { and, eq, isNotNull } from "drizzle-orm";
import { track, type EventSource } from "@/server/analytics";
import { botT } from "@/server/bot/i18n";
import { getDb, schema } from "@/server/db";
import { hasPii, maskPii } from "@/server/moderation/pii";
import { safeSend } from "@/server/notify/telegram";
import { complaintUrl } from "@/lib/urls";
import { ComplaintError } from "./errors";

const MAX_CLARIFICATION = 1000;

/**
 * «Не помогло»: автор одной фразой объясняет, что не так. Текст уже с маской ПДн:
 * виден на публичной странице («Клиент: не помогло»), в кабинете и в Telegram-чате
 * алертов компании; жалоба — «не решено».
 */
export async function addAuthorClarification(input: {
  complaintId: string;
  userId: string;
  text: string;
  source: EventSource;
}): Promise<{ companyName: string; masked: boolean }> {
  const masked = maskPii(input.text.trim().slice(0, MAX_CLARIFICATION));
  if (!masked.text) throw new ComplaintError("empty");
  const db = getDb();

  const result = await db.transaction(async (tx) => {
    const [row] = await tx
      .select({ complaint: schema.complaints, companyName: schema.companies.name })
      .from(schema.complaints)
      .innerJoin(schema.companies, eq(schema.complaints.companyId, schema.companies.id))
      .where(eq(schema.complaints.id, input.complaintId))
      .for("update", { of: schema.complaints });
    if (!row) throw new ComplaintError("not_found");
    if (row.complaint.authorId !== input.userId) throw new ComplaintError("not_author");

    await tx.insert(schema.messages).values({
      complaintId: row.complaint.id,
      authorType: "user",
      userId: input.userId,
      body: masked.text,
      visibility: "public",
    });
    await tx
      .update(schema.complaints)
      .set({
        status: row.complaint.status === "escalated" ? "escalated" : "not_resolved",
        resolvedAt: null,
        updatedAt: new Date(),
      })
      .where(eq(schema.complaints.id, row.complaint.id));
    return row;
  });

  const chats = await db
    .selectDistinct({ chatId: schema.businessMembers.telegramChatId })
    .from(schema.businessMembers)
    .where(
      and(
        eq(schema.businessMembers.companyId, result.complaint.companyId),
        isNotNull(schema.businessMembers.telegramChatId),
      ),
    );
  if (chats.length) {
    const text = botT("ru")("alert.clarification", {
      number: result.complaint.number,
      text: masked.text,
      url: complaintUrl(result.complaint.number),
    });
    await Promise.all(chats.map((c) => (c.chatId ? safeSend(c.chatId, text) : false)));
  }

  await track({
    name: "complaint_clarified",
    userId: input.userId,
    source: input.source,
    props: { complaint_id: result.complaint.id, company_id: result.complaint.companyId },
  });
  return { companyName: result.companyName, masked: hasPii(masked) };
}
