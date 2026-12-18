import "server-only";
import { and, eq, gt, isNotNull, isNull, or } from "drizzle-orm";
import { InlineKeyboard } from "grammy";
import { checkReply, missingForSubstantive, type ReplyCheck } from "@/server/ai/reply-check";
import { track } from "@/server/analytics";
import { encodeCallback } from "@/server/bot/callbacks";
import { botT, type BotLang, type BotT } from "@/server/bot/i18n";
import { getDb, schema } from "@/server/db";
import { getTelegramApi } from "@/server/notify/telegram";
import { appUrl } from "@/lib/urls";
import { companyDraftFor } from "./company-draft";
import { postCompanyResponse } from "./respond";

/**
 * Ответ компании прямо из Telegram. В личный чат привязанного сотрудника
 * (business_members.telegram_chat_id = его Telegram id) приходит AI-черновик,
 * уже прошедший reply-check, с кнопками [Отправить] [Править] [Открыть в кабинете].
 * «Править» — сотрудник присылает свой текст ответом, бот проверяет его заново.
 */

export const STAFF_LANG: BotLang = "ru";
export const STAFF_REPLY_MIN = 10;
export const STAFF_REPLY_MAX = 4000;

const d = schema.replyDrafts;
const POINTS = ["onPoint", "hasAction", "hasDeadline", "hasNextStep"] as const;

export function renderStaffCard(
  t: BotT,
  input: { number: number; text: string; fromAi: boolean; check: ReplyCheck | null },
): string {
  const lines = [
    t(input.fromAi ? "staff.draftAi" : "staff.draftOwn", { number: input.number }),
    "",
    input.text,
    "",
  ];
  const c = input.check;
  if (!c) {
    lines.push(t("staff.noCheck"));
  } else {
    lines.push(t(`staff.verdict.${c.verdict}`));
    lines.push(POINTS.map((p) => `${c[p] ? "✓" : "✗"} ${t(`staff.point.${p}`)}`).join("\n"));
    for (const m of missingForSubstantive(c)) lines.push(`→ ${t(`staff.missing.${m}`)}`);
  }
  return lines.join("\n");
}

export function staffKeyboard(t: BotT, draftId: string, number: number): InlineKeyboard {
  const kb = new InlineKeyboard()
    .text(t("btn.staffSend"), encodeCallback({ kind: "staffSend", draftId }))
    .text(t("btn.staffEdit"), encodeCallback({ kind: "staffEdit", draftId }));
  // Telegram не принимает localhost в URL-кнопках.
  const url = `${appUrl()}/${STAFF_LANG}/cabinet/c/${number}`;
  if (url.startsWith("https://")) kb.row().url(t("btn.staffOpen"), url);
  return kb;
}

/** Новая конкретная жалоба: черновик + проверка → в личку каждому привязанному сотруднику. */
export async function sendStaffDrafts(complaintId: string): Promise<number> {
  const tg = getTelegramApi();
  if (!tg) return 0;
  const db = getDb();
  const [complaint] = await db
    .select({ id: schema.complaints.id, number: schema.complaints.number, companyId: schema.complaints.companyId, body: schema.complaints.body, lang: schema.complaints.lang })
    .from(schema.complaints)
    .where(eq(schema.complaints.id, complaintId));
  if (!complaint) return 0;
  // Только личные чаты (id > 0): в группах бот не обрабатывает кнопки.
  const members = await db
    .select({ id: schema.businessMembers.id, chatId: schema.businessMembers.telegramChatId })
    .from(schema.businessMembers)
    .where(
      and(
        eq(schema.businessMembers.companyId, complaint.companyId),
        isNotNull(schema.businessMembers.telegramChatId),
        gt(schema.businessMembers.telegramChatId, 0),
      ),
    );
  if (!members.length) return 0;

  const draft = await companyDraftFor(complaint.id);
  if (!draft) return 0;
  const check = await checkReply({ complaintText: complaint.body, replyText: draft.text, lang: draft.lang });
  const t = botT(STAFF_LANG);

  let sent = 0;
  for (const member of members) {
    const [row] = await db
      .insert(d)
      .values({ complaintId: complaint.id, memberId: member.id, body: draft.text, check, fromAi: true, chatId: member.chatId! })
      .returning({ id: d.id });
    try {
      const msg = await tg.sendMessage(
        member.chatId!,
        renderStaffCard(t, { number: complaint.number, text: draft.text, fromAi: true, check }),
        { reply_markup: staffKeyboard(t, row.id, complaint.number), link_preview_options: { is_disabled: true } },
      );
      await db.update(d).set({ cardMessageId: msg.message_id }).where(eq(d.id, row.id));
      sent++;
    } catch (error) {
      console.warn("[staff] draft send failed", member.chatId, String(error));
    }
  }
  return sent;
}

export type StaffDraftAccess =
  | {
      ok: true;
      draft: typeof d.$inferSelect;
      number: number;
      complaintBody: string;
      complaintLang: "uz" | "ru";
      companyId: string;
    }
  | { ok: false; reason: "not_found" | "forbidden" | "sent" };

/**
 * Черновик доступен только сотруднику, которому он адресован, и только пока
 * его Telegram привязан к той же компании.
 */
export async function staffDraftFor(draftId: string, telegramId: number): Promise<StaffDraftAccess> {
  const db = getDb();
  const [row] = await db
    .select({
      draft: d,
      number: schema.complaints.number,
      complaintBody: schema.complaints.body,
      complaintLang: schema.complaints.lang,
      companyId: schema.complaints.companyId,
      memberCompanyId: schema.businessMembers.companyId,
      memberChatId: schema.businessMembers.telegramChatId,
    })
    .from(d)
    .innerJoin(schema.complaints, eq(d.complaintId, schema.complaints.id))
    .innerJoin(schema.businessMembers, eq(d.memberId, schema.businessMembers.id))
    .where(eq(d.id, draftId));
  if (!row) return { ok: false, reason: "not_found" };
  if (row.memberChatId !== telegramId || row.memberCompanyId !== row.companyId) return { ok: false, reason: "forbidden" };
  if (row.draft.sentAt) return { ok: false, reason: "sent" };
  return {
    ok: true,
    draft: row.draft,
    number: row.number,
    complaintBody: row.complaintBody,
    complaintLang: row.complaintLang === "ru" ? "ru" : "uz",
    companyId: row.companyId,
  };
}

/** Черновик, на сообщение которого (карточку или подсказку «Править») ответили. */
export async function staffDraftIdByReply(chatId: number, messageId: number): Promise<string | null> {
  const [row] = await getDb()
    .select({ id: d.id })
    .from(d)
    .where(
      and(
        eq(d.chatId, chatId),
        isNull(d.sentAt),
        or(eq(d.cardMessageId, messageId), eq(d.promptMessageId, messageId)),
      ),
    )
    .limit(1);
  return row?.id ?? null;
}

/** Публикует черновик как публичный ответ компании. Повторное нажатие ничего не шлёт. */
export async function sendStaffDraft(draftId: string, telegramId: number): Promise<StaffDraftAccess> {
  const access = await staffDraftFor(draftId, telegramId);
  if (!access.ok) return access;
  const [claimed] = await getDb()
    .update(d)
    .set({ sentAt: new Date() })
    .where(and(eq(d.id, draftId), isNull(d.sentAt)))
    .returning({ id: d.id });
  if (!claimed) return { ok: false, reason: "sent" };
  try {
    await postCompanyResponse({
      complaintId: access.draft.complaintId,
      memberId: access.draft.memberId,
      body: access.draft.body,
      visibility: "public",
      fromAiDraft: access.draft.fromAi,
      check: access.draft.check,
      source: "bot",
    });
  } catch (error) {
    await getDb().update(d).set({ sentAt: null }).where(eq(d.id, draftId));
    throw error;
  }
  return access;
}

/** Свой текст сотрудника: заменяет черновик и проходит ту же проверку. */
export async function reviseStaffDraft(
  draftId: string,
  telegramId: number,
  text: string,
): Promise<StaffDraftAccess & { check?: ReplyCheck | null }> {
  const access = await staffDraftFor(draftId, telegramId);
  if (!access.ok) return access;
  const check = await checkReply({ complaintText: access.complaintBody, replyText: text, lang: access.complaintLang });
  await getDb().update(d).set({ body: text, check, fromAi: false }).where(eq(d.id, draftId));
  await track({
    name: "staff_draft_edited",
    anonId: `member:${access.draft.memberId}`,
    source: "bot",
    props: { complaint_id: access.draft.complaintId, company_id: access.companyId, verdict: check?.verdict ?? null },
  });
  return { ...access, draft: { ...access.draft, body: text, check, fromAi: false }, check };
}

export async function setDraftMessages(draftId: string, ids: { cardMessageId?: number; promptMessageId?: number }) {
  await getDb().update(d).set(ids).where(eq(d.id, draftId));
}
