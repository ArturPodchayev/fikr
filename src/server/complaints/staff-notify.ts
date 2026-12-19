import "server-only";
import { eq } from "drizzle-orm";
import { InlineKeyboard } from "grammy";
import { encodeCallback } from "@/server/bot/callbacks";
import { botT, formatDuration, type BotLang, type BotT } from "@/server/bot/i18n";
import { getDb, schema } from "@/server/db";
import { maskPii } from "@/server/moderation/pii";
import { getTelegramApi } from "@/server/notify/telegram";
import { appUrl } from "@/lib/urls";
import { staffRecipients, type StaffMember } from "./staff-members";

/**
 * Уведомление сотруднику компании о новом отзыве — прямо в бот, без настройки
 * в кабинете. Ответить можно отсюда же: [Ответить] пишет свой текст или голос,
 * [AI-черновик] просит черновик у DeepSeek. Выключается «/notify off».
 */

const EXCERPT_MAX = 700;

export interface StaffAlert {
  complaintId: string;
  number: number;
  companyName: string;
  topic: string | null;
  urgency: "low" | "normal" | "high" | "critical";
  /** Текст отзыва уже с замаскированными ПДн. */
  excerpt: string;
  createdAt: Date;
}

export function renderStaffAlert(t: BotT, alert: StaffAlert, now: Date = new Date()): string {
  return t("staff.alert.card", {
    number: alert.number,
    company: alert.companyName,
    topic: alert.topic ?? "—",
    urgency: t(`alert.urgency.${alert.urgency}`),
    text: alert.excerpt,
    waiting: formatDuration(t, now.getTime() - alert.createdAt.getTime()),
  });
}

/** [✍️ Ответить] [🤖 AI-черновик] и ссылка в кабинет (Telegram не берёт localhost). */
export function staffAlertKeyboard(t: BotT, complaintId: string, number: number, lang: BotLang): InlineKeyboard {
  const kb = new InlineKeyboard()
    .text(t("btn.staffReply"), encodeCallback({ kind: "staffReply", complaintId }))
    .text(t("btn.staffAiDraft"), encodeCallback({ kind: "staffAiDraft", complaintId }));
  const url = `${appUrl()}/${lang}/cabinet/c/${number}`;
  if (url.startsWith("https://")) kb.row().url(t("btn.staffOpen"), url);
  return kb;
}

/** Данные отзыва для карточки: ПДн маскируем до того, как текст уйдёт в чат. */
export async function staffAlertFor(complaintId: string, lang: BotLang): Promise<StaffAlert | null> {
  const c = schema.complaints;
  const [row] = await getDb()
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
  const body = row.complaint.body;
  const masked = maskPii(body).text;
  return {
    complaintId: row.complaint.id,
    number: row.complaint.number,
    companyName: row.companyName,
    topic: (lang === "ru" ? row.topicRu : row.topicUz) ?? null,
    urgency: row.complaint.urgency,
    excerpt: masked.length > EXCERPT_MAX ? `${masked.slice(0, EXCERPT_MAX)}…` : masked,
    createdAt: row.complaint.createdAt,
  };
}

/** Шлёт уведомление каждому сотруднику компании. Возвращает число доставленных. */
export async function notifyStaffOfComplaint(complaintId: string): Promise<number> {
  const tg = getTelegramApi();
  if (!tg) return 0;
  const [complaint] = await getDb()
    .select({ companyId: schema.complaints.companyId, audience: schema.complaints.audience })
    .from(schema.complaints)
    .where(eq(schema.complaints.id, complaintId));
  if (!complaint) return 0;

  // Сотрудник с блоком получает только свой сегмент; без блока — все отзывы.
  const members = await staffRecipients(complaint.companyId, complaint.audience ?? null);
  if (!members.length) return 0;

  // Карточка зависит только от языка: на двоих сотрудников — максимум два запроса.
  const byLang = new Map<BotLang, StaffAlert | null>();
  let sent = 0;
  for (const member of members) {
    if (!byLang.has(member.lang)) byLang.set(member.lang, await staffAlertFor(complaintId, member.lang));
    const alert = byLang.get(member.lang);
    if (!alert) continue;
    if (await sendStaffAlert(member, alert)) sent++;
  }
  return sent;
}

async function sendStaffAlert(member: StaffMember, alert: StaffAlert): Promise<boolean> {
  const tg = getTelegramApi();
  if (!tg) return false;
  const t = botT(member.lang);
  try {
    await tg.sendMessage(member.chatId, renderStaffAlert(t, alert), {
      reply_markup: staffAlertKeyboard(t, alert.complaintId, alert.number, member.lang),
      link_preview_options: { is_disabled: true },
    });
    return true;
  } catch (error) {
    console.warn("[staff] alert send failed", member.chatId, String(error));
    return false;
  }
}
