import "server-only";
import { asc, eq } from "drizzle-orm";
import { generateReplyDraft } from "@/server/ai/reply-draft";
import { getDb, schema } from "@/server/db";

export interface CompanyDraft {
  text: string;
  source: "llm" | "template";
  lang: "uz" | "ru";
}

/**
 * AI-черновик ответа компании с её tone of voice и шаблонами — для кабинета и
 * для Telegram сотрудника. Права проверяет вызывающий. Отвечаем на языке жалобы.
 */
export async function companyDraftFor(complaintId: string, fallbackLang: "uz" | "ru" = "uz"): Promise<CompanyDraft | null> {
  const db = getDb();
  const c = schema.complaints;
  const [row] = await db
    .select({
      complaint: c,
      companyName: schema.companies.name,
      topicRu: schema.topics.nameRu,
      topicUz: schema.topics.nameUz,
    })
    .from(c)
    .innerJoin(schema.companies, eq(c.companyId, schema.companies.id))
    .leftJoin(schema.topics, eq(c.topicId, schema.topics.id))
    .where(eq(c.id, complaintId));
  if (!row) return null;
  const complaint = row.complaint;

  const [settings] = await db
    .select({ tone: schema.companySettings.toneOfVoice })
    .from(schema.companySettings)
    .where(eq(schema.companySettings.companyId, complaint.companyId));
  const templates = await db
    .select({ title: schema.responseTemplates.title, body: schema.responseTemplates.body })
    .from(schema.responseTemplates)
    .where(eq(schema.responseTemplates.companyId, complaint.companyId))
    .orderBy(asc(schema.responseTemplates.createdAt));
  const thread = await db
    .select({ from: schema.messages.authorType, body: schema.messages.body })
    .from(schema.messages)
    .where(eq(schema.messages.complaintId, complaint.id))
    .orderBy(asc(schema.messages.createdAt));

  const lang = complaint.lang === "ru" || complaint.lang === "uz" ? complaint.lang : fallbackLang;
  const draft = await generateReplyDraft({
    lang,
    companyName: row.companyName,
    complaintNumber: complaint.number,
    body: complaint.body,
    transcript: complaint.transcript,
    topic: (lang === "ru" ? row.topicRu : row.topicUz) ?? null,
    toneOfVoice: settings?.tone ?? null,
    templates,
    thread,
  });
  return { ...draft, lang };
}
