import "server-only";
import { and, eq, isNotNull } from "drizzle-orm";
import { botT, isBotLang } from "@/server/bot/i18n";
import { getDb, schema } from "@/server/db";
import { runAfterResponse } from "@/server/background";
import { detectSpike } from "@/server/incidents";
import { notifyStaffOfComplaint } from "./staff-notify";
import { safeSend } from "@/server/notify/telegram";
import { complaintUrl } from "@/lib/urls";

/** Язык алертов в чатах компаний (настройка появится в кабинете). */
const BUSINESS_ALERT_LANG = "ru";

/**
 * Алерт о новой жалобе в Telegram-чаты компании + проверка всплеска.
 * Сигнал о сбое алерт по одной жалобе не шлёт — только инцидент.
 * Возвращает id инцидента, если жалоба к нему присоединена.
 */
export async function onComplaintCreated(complaintId: string): Promise<string | null> {
  const db = getDb();
  const [row] = await db
    .select({
      complaint: schema.complaints,
      topicRu: schema.topics.nameRu,
      topicUz: schema.topics.nameUz,
    })
    .from(schema.complaints)
    .leftJoin(schema.topics, eq(schema.complaints.topicId, schema.topics.id))
    .where(eq(schema.complaints.id, complaintId));
  if (!row) return null;
  const c = row.complaint;
  const signal = c.kind === "signal";

  const chats = await db
    .selectDistinct({ chatId: schema.businessMembers.telegramChatId })
    .from(schema.businessMembers)
    .where(
      and(
        eq(schema.businessMembers.companyId, c.companyId),
        isNotNull(schema.businessMembers.telegramChatId),
      ),
    );

  if (chats.length && !signal) {
    const lang = isBotLang(BUSINESS_ALERT_LANG) ? BUSINESS_ALERT_LANG : "ru";
    const t = botT(lang);
    const excerpt = c.body.length > 400 ? `${c.body.slice(0, 400)}…` : c.body;
    const text = t("alert.newComplaint", {
      number: c.number,
      topic: (lang === "ru" ? row.topicRu : row.topicUz) ?? "—",
      urgency: t(`alert.urgency.${c.urgency}`),
      excerpt,
      url: complaintUrl(c.number),
    });
    await Promise.all(
      chats.map((chat) => (chat.chatId ? safeSend(chat.chatId, text) : false)),
    );
  }

  // Конкретной жалобе — уведомление в личку сотрудникам: ответить можно прямо из бота.
  if (!signal) runAfterResponse("staff alerts", () => notifyStaffOfComplaint(c.id));

  const spike = await detectSpike(c.companyId, { signal });
  return spike?.incidentId ?? null;
}
