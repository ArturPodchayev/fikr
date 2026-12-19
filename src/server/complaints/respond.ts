import "server-only";
import { eq } from "drizzle-orm";
import { InlineKeyboard } from "grammy";
import { checkReply, type ReplyCheck } from "@/server/ai/reply-check";
import { track, type EventSource } from "@/server/analytics";
import { encodeCallback } from "@/server/bot/callbacks";
import { formatIncidentDate } from "@/server/bot/card";
import { botT, isBotLang } from "@/server/bot/i18n";
import { getDb, schema } from "@/server/db";
import { safeSend } from "@/server/notify/telegram";
import { complaintUrl } from "@/lib/urls";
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
  /** Проверка уже сделана (черновик из Telegram) — не зовём LLM второй раз. */
  check?: ReplyCheck | null;
  source?: EventSource;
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
    source: input.source ?? "web",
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

  if (input.visibility === "public") {
    await checkAndStoreReply(result.messageId, {
      complaintText: result.complaint.body,
      replyText: input.body,
      lang: result.complaint.lang === "ru" ? "ru" : "uz",
      complaintId: result.complaint.id,
      companyId: result.complaint.companyId,
      memberId: input.memberId,
      check: input.check,
    }).catch((error) => console.error("[respond] reply check failed", error));
  }

  await notifyAuthorOfResponse(result.messageId).catch((error) =>
    console.error("[respond] author notification failed", error),
  );
  return { messageId: result.messageId };
}

/**
 * Проверка публичного ответа: по делу или отписка, обещанный срок.
 * LLM недоступен — проверки нет, на странице ничего не показываем.
 */
async function checkAndStoreReply(
  messageId: string,
  input: {
    complaintText: string;
    replyText: string;
    lang: "uz" | "ru";
    complaintId: string;
    companyId: string;
    memberId: string;
    check?: ReplyCheck | null;
  },
): Promise<ReplyCheck | null> {
  const check = input.check ?? (await checkReply(input));
  if (!check) return null;
  await getDb()
    .update(schema.messages)
    .set({ check, promisedUntil: check.promisedUntil })
    .where(eq(schema.messages.id, messageId));
  const props = { complaint_id: input.complaintId, company_id: input.companyId, message_id: messageId };
  await track({
    name: "reply_checked",
    anonId: `member:${input.memberId}`,
    source: "server",
    props: { ...props, verdict: check.verdict, on_point: check.onPoint, has_action: check.hasAction, has_deadline: check.hasDeadline, has_next_step: check.hasNextStep, promised: Boolean(check.promisedUntil) },
  });
  if (check.promisedUntil) {
    await track({
      name: "promise_set",
      anonId: `member:${input.memberId}`,
      source: "server",
      props: { ...props, promised_until: check.promisedUntil },
    });
  }
  return check;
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
  const notes = [
    row.message.visibility === "private" ? t("response.privateNote") : null,
    row.message.check?.plainSummary ? t("response.meaning", { text: row.message.check.plainSummary }) : null,
    row.message.promisedUntil ? t("response.promised", { date: formatIncidentDate(row.message.promisedUntil, lang) }) : null,
  ].filter(Boolean);
  const body = [row.message.body, ...notes].join("\n\n");
  const keyboard = new InlineKeyboard()
    .text(t("btn.resolved"), encodeCallback({ kind: "resolve", complaintId: row.complaintId, resolved: true }))
    .text(t("btn.notResolved"), encodeCallback({ kind: "resolve", complaintId: row.complaintId, resolved: false }));
  // Ссылка на публичную страницу отзыва: Telegram не принимает localhost в кнопках.
  const url = complaintUrl(row.number, lang);
  if (url.startsWith("https://")) keyboard.row().url(t("btn.openComplaint"), url);

  return safeSend(
    row.telegramId,
    t("response.notify", { company: row.companyName, number: row.number, text: body }),
    keyboard,
  );
}
