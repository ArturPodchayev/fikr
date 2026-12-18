import "server-only";
import { and, asc, eq, isNull } from "drizzle-orm";
import { checkReply, missingForSubstantive, type ReplyCheck } from "@/server/ai/reply-check";
import { generateReplyDraft } from "@/server/ai/reply-draft";
import { track } from "@/server/analytics";
import { postCompanyResponse } from "@/server/complaints/respond";
import { getDb, schema } from "@/server/db";
import { createSignedUrl, isStorageConfigured } from "@/server/storage";
import type { CabinetMember } from "./auth";

/**
 * Жалоба глазами компании: полный текст, вложения, приватная переписка.
 * Каждая функция принимает сотрудника и ищет жалобу только среди жалоб
 * его компании — чужой номер даёт null, как будто жалобы нет.
 */

const c = schema.complaints;

async function findOwnComplaint(member: CabinetMember, number: number) {
  const [row] = await getDb()
    .select({
      complaint: c,
      topicUz: schema.topics.nameUz,
      topicRu: schema.topics.nameRu,
      authorFirstName: schema.users.firstName,
    })
    .from(c)
    .leftJoin(schema.topics, eq(c.topicId, schema.topics.id))
    .innerJoin(schema.users, eq(c.authorId, schema.users.id))
    .where(and(eq(c.number, number), eq(c.companyId, member.companyId), isNull(c.hiddenAt)))
    .limit(1);
  return row ?? null;
}

export async function getCabinetComplaint(member: CabinetMember, number: number) {
  const row = await findOwnComplaint(member, number);
  if (!row) return null;
  const db = getDb();
  // Последовательно (историческое; с драйвером pg можно параллелить).
  const thread = await db
    .select({
      id: schema.messages.id,
      authorType: schema.messages.authorType,
      body: schema.messages.body,
      visibility: schema.messages.visibility,
      fromAiDraft: schema.messages.fromAiDraft,
      check: schema.messages.check,
      promisedUntil: schema.messages.promisedUntil,
      promiseKept: schema.messages.promiseKept,
      createdAt: schema.messages.createdAt,
      memberEmail: schema.businessMembers.email,
    })
    .from(schema.messages)
    .leftJoin(schema.businessMembers, eq(schema.messages.memberId, schema.businessMembers.id))
    .where(eq(schema.messages.complaintId, row.complaint.id))
    .orderBy(asc(schema.messages.createdAt));
  const attachments = await db
    .select()
    .from(schema.complaintAttachments)
    .where(eq(schema.complaintAttachments.complaintId, row.complaint.id))
    .orderBy(asc(schema.complaintAttachments.createdAt));
  const [resolution] = await db
    .select()
    .from(schema.resolutions)
    .where(eq(schema.resolutions.complaintId, row.complaint.id));
  return { ...row, thread, attachments, resolution: resolution ?? null };
}

export interface AttachmentLink {
  id: string;
  kind: "voice" | "photo";
  mimeType: string | null;
  url: string | null;
}

/** Подписанные ссылки на приватные файлы. null в url — не удалось подписать. */
export async function signAttachments(
  attachments: { id: string; kind: "voice" | "photo"; storagePath: string; mimeType: string | null }[],
): Promise<{ configured: boolean; links: AttachmentLink[] }> {
  if (!isStorageConfigured()) return { configured: false, links: [] };
  const links = await Promise.all(
    attachments.map(async (a) => ({
      id: a.id,
      kind: a.kind,
      mimeType: a.mimeType,
      url: await createSignedUrl(a.storagePath, 3600).catch((error) => {
        console.error("[cabinet] sign attachment failed", a.id, error);
        return null;
      }),
    })),
  );
  return { configured: true, links };
}

/** «Взять в работу»: только из статуса new. Возвращает false, если менять нечего. */
export async function takeInWork(member: CabinetMember, number: number): Promise<boolean> {
  const updated = await getDb()
    .update(c)
    .set({ status: "in_progress", updatedAt: new Date() })
    .where(and(eq(c.number, number), eq(c.companyId, member.companyId), eq(c.status, "new")))
    .returning({ id: c.id });
  if (!updated.length) return false;
  await track({
    name: "complaint_taken",
    anonId: `member:${member.id}`,
    source: "web",
    props: { complaint_id: updated[0].id, company_id: member.companyId },
  });
  return true;
}

/** Ответ из кабинета: таймер, карма и уведомление автору — в postCompanyResponse. */
export async function replyToComplaint(
  member: CabinetMember,
  number: number,
  input: { body: string; visibility: "public" | "private"; fromAiDraft: boolean },
): Promise<boolean> {
  const row = await findOwnComplaint(member, number);
  if (!row) return false;
  await postCompanyResponse({
    complaintId: row.complaint.id,
    memberId: member.id,
    body: input.body,
    visibility: input.visibility,
    fromAiDraft: input.fromAiDraft,
  });
  return true;
}

/** AI-черновик с tone of voice и шаблонами компании. */
export async function draftReply(
  member: CabinetMember,
  number: number,
  uiLocale: "uz" | "ru",
): Promise<{ text: string; source: "llm" | "template" } | null> {
  const data = await getCabinetComplaint(member, number);
  if (!data) return null;
  const db = getDb();
  const [settings] = await db
    .select({ tone: schema.companySettings.toneOfVoice })
    .from(schema.companySettings)
    .where(eq(schema.companySettings.companyId, member.companyId));
  const templates = await db
    .select({ title: schema.responseTemplates.title, body: schema.responseTemplates.body })
    .from(schema.responseTemplates)
    .where(eq(schema.responseTemplates.companyId, member.companyId))
    .orderBy(asc(schema.responseTemplates.createdAt));

  // Отвечаем на языке жалобы; если он неизвестен — на языке интерфейса.
  const lang = data.complaint.lang === "ru" || data.complaint.lang === "uz" ? data.complaint.lang : uiLocale;
  const draft = await generateReplyDraft({
    lang,
    companyName: member.companyName,
    complaintNumber: data.complaint.number,
    body: data.complaint.body,
    transcript: data.complaint.transcript,
    topic: (lang === "ru" ? data.topicRu : data.topicUz) ?? null,
    toneOfVoice: settings?.tone ?? null,
    templates,
    thread: data.thread.map((m) => ({ from: m.authorType, body: m.body })),
  });

  await track({
    name: "ai_draft_generated",
    anonId: `member:${member.id}`,
    source: "web",
    props: { complaint_id: data.complaint.id, company_id: member.companyId, draft_source: draft.source, lang },
  });
  return draft;
}

export interface DraftCheck {
  verdict: ReplyCheck["verdict"];
  missing: ReturnType<typeof missingForSubstantive>;
  promisedUntil: string | null;
}

/** Проверка черновика до отправки: то же, что увидит клиент, плюс чего не хватает. */
export async function checkDraft(member: CabinetMember, number: number, body: string): Promise<DraftCheck | null> {
  const row = await findOwnComplaint(member, number);
  if (!row) return null;
  const check = await checkReply({
    complaintText: row.complaint.body,
    replyText: body,
    lang: row.complaint.lang === "ru" ? "ru" : "uz",
  });
  if (!check) return null;
  return { verdict: check.verdict, missing: missingForSubstantive(check), promisedUntil: check.promisedUntil };
}

/** «Оспорить метку»: запись в журнал модерации, метка остаётся до решения модератора. */
export async function disputeReplyLabel(member: CabinetMember, number: number, messageId: string): Promise<boolean> {
  const row = await findOwnComplaint(member, number);
  if (!row) return false;
  const db = getDb();
  const m = schema.messages;
  const [message] = await db
    .select({ id: m.id, check: m.check })
    .from(m)
    .where(and(eq(m.id, messageId), eq(m.complaintId, row.complaint.id), eq(m.authorType, "company")));
  if (!message?.check || message.check.disputedAt) return false;

  await db.transaction(async (tx) => {
    await tx
      .update(m)
      .set({ check: { ...message.check!, disputedAt: new Date().toISOString() } })
      .where(eq(m.id, message.id));
    await tx.insert(schema.moderationLog).values({
      complaintId: row.complaint.id,
      action: "reply_label_disputed",
      actor: `member:${member.id}`,
      details: { messageId: message.id, verdict: message.check!.verdict },
    });
  });
  await track({
    name: "reply_label_disputed",
    anonId: `member:${member.id}`,
    source: "web",
    props: { complaint_id: row.complaint.id, company_id: member.companyId, message_id: message.id, verdict: message.check.verdict },
  });
  return true;
}
