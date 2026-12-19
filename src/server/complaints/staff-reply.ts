import "server-only";
import { and, eq, isNull, or } from "drizzle-orm";
import { InlineKeyboard } from "grammy";
import { checkReply, missingForSubstantive, type ReplyCheck } from "@/server/ai/reply-check";
import { track } from "@/server/analytics";
import { encodeCallback } from "@/server/bot/callbacks";
import { type BotLang, type BotT } from "@/server/bot/i18n";
import { getDb, schema } from "@/server/db";
import { appUrl } from "@/lib/urls";
import { companyDraftFor } from "./company-draft";
import { postCompanyResponse } from "./respond";
import { staffMemberByTelegram, type StaffMember } from "./staff-members";

/**
 * Ответ компании прямо из Telegram. Сотрудник получает уведомление о новом
 * отзыве (staff-notify) и отвечает оттуда: своим текстом, голосом или
 * AI-черновиком. Любой вариант проходит reply-check и показывается чек-листом
 * с кнопками [Отправить] [Изменить] [Отмена] — опубликовать можно только то,
 * что сотрудник видел.
 */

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

export function staffKeyboard(t: BotT, draftId: string, number: number, lang: BotLang): InlineKeyboard {
  const kb = new InlineKeyboard()
    .text(t("btn.staffSend"), encodeCallback({ kind: "staffSend", draftId }))
    .text(t("btn.staffEdit"), encodeCallback({ kind: "staffEdit", draftId }))
    .row()
    .text(t("btn.staffCancel"), encodeCallback({ kind: "staffCancel", draftId }));
  // Telegram не принимает localhost в URL-кнопках.
  const url = `${appUrl()}/${lang}/cabinet/c/${number}`;
  if (url.startsWith("https://")) kb.row().url(t("btn.staffOpen"), url);
  return kb;
}

/** Отзыв и права сотрудника для работы с черновиком. */
export interface StaffTarget {
  member: StaffMember;
  number: number;
  complaintBody: string;
  complaintLang: "uz" | "ru";
}

export type StaffStart =
  | { ok: true; draftId: string; number: number; text: string; fromAi: boolean; check: ReplyCheck | null; lang: BotLang }
  | { ok: false; reason: "not_found" | "forbidden" | "answered" | "no_draft" };

/** Отзыв своей компании и сотрудник, который его открыл. */
export async function staffTargetFor(complaintId: string, telegramId: number): Promise<StaffTarget | { ok: false; reason: "not_found" | "forbidden" }> {
  const member = await staffMemberByTelegram(telegramId);
  if (!member) return { ok: false, reason: "forbidden" };
  const [row] = await getDb()
    .select({
      number: schema.complaints.number,
      body: schema.complaints.body,
      lang: schema.complaints.lang,
      companyId: schema.complaints.companyId,
    })
    .from(schema.complaints)
    .where(eq(schema.complaints.id, complaintId));
  if (!row) return { ok: false, reason: "not_found" };
  if (row.companyId !== member.companyId) return { ok: false, reason: "forbidden" };
  return {
    member,
    number: row.number,
    complaintBody: row.body,
    complaintLang: row.lang === "ru" ? "ru" : "uz",
  };
}

function isTarget(value: StaffTarget | { ok: false }): value is StaffTarget {
  return !("ok" in value);
}

/**
 * Черновик сотрудника по отзыву: один неотправленный на пару (отзыв, сотрудник),
 * чтобы повторный «AI-черновик» не плодил карточки с разными кнопками.
 */
async function upsertDraft(
  target: StaffTarget,
  complaintId: string,
  body: string,
  check: ReplyCheck | null,
  fromAi: boolean,
): Promise<string> {
  const db = getDb();
  const [existing] = await db
    .select({ id: d.id })
    .from(d)
    .where(and(eq(d.complaintId, complaintId), eq(d.memberId, target.member.id), isNull(d.sentAt)))
    .limit(1);
  if (existing) {
    await db.update(d).set({ body, check, fromAi, promptMessageId: null }).where(eq(d.id, existing.id));
    return existing.id;
  }
  const [row] = await db
    .insert(d)
    .values({ complaintId, memberId: target.member.id, body, check, fromAi, chatId: target.member.chatId })
    .returning({ id: d.id });
  return row.id;
}

/** «🤖 AI-черновик»: DeepSeek пишет ответ, он сразу проходит детектор отписок. */
export async function startAiDraft(complaintId: string, telegramId: number): Promise<StaffStart> {
  const target = await staffTargetFor(complaintId, telegramId);
  if (!isTarget(target)) return target;
  const draft = await companyDraftFor(complaintId, target.member.lang);
  if (!draft) return { ok: false, reason: "no_draft" };
  const check = await checkReply({
    complaintText: target.complaintBody,
    replyText: draft.text,
    lang: draft.lang,
  });
  const draftId = await upsertDraft(target, complaintId, draft.text, check, true);
  await track({
    name: "staff_draft_requested",
    anonId: `member:${target.member.id}`,
    source: "bot",
    props: { complaint_id: complaintId, company_id: target.member.companyId, draft_source: draft.source },
  });
  return { ok: true, draftId, number: target.number, text: draft.text, fromAi: true, check, lang: target.member.lang };
}

/** «✍️ Ответить»: свой текст (или расшифрованный голос) сотрудника. */
export async function startOwnDraft(complaintId: string, telegramId: number, text: string): Promise<StaffStart> {
  const target = await staffTargetFor(complaintId, telegramId);
  if (!isTarget(target)) return target;
  const check = await checkReply({
    complaintText: target.complaintBody,
    replyText: text,
    lang: target.complaintLang,
  });
  const draftId = await upsertDraft(target, complaintId, text, check, false);
  return { ok: true, draftId, number: target.number, text, fromAi: false, check, lang: target.member.lang };
}

export type StaffDraftAccess =
  | {
      ok: true;
      draft: typeof d.$inferSelect;
      number: number;
      complaintBody: string;
      complaintLang: "uz" | "ru";
      companyId: string;
      /** Язык сотрудника: на нём карточка и кнопки. */
      lang: BotLang;
    }
  | { ok: false; reason: "not_found" | "forbidden" | "sent" };

/**
 * Черновик доступен только сотруднику, которому он адресован, и только пока
 * его Telegram привязан к той же компании. Узнаём и по личному входу
 * (telegram_user_id), и по привязанному чату (telegram_chat_id).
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
      memberUserId: schema.businessMembers.telegramUserId,
      memberRevokedAt: schema.businessMembers.revokedAt,
    })
    .from(d)
    .innerJoin(schema.complaints, eq(d.complaintId, schema.complaints.id))
    .innerJoin(schema.businessMembers, eq(d.memberId, schema.businessMembers.id))
    .where(eq(d.id, draftId));
  if (!row) return { ok: false, reason: "not_found" };
  const isOwner = row.memberChatId === telegramId || row.memberUserId === telegramId;
  if (!isOwner || row.memberRevokedAt || row.memberCompanyId !== row.companyId) {
    return { ok: false, reason: "forbidden" };
  }
  if (row.draft.sentAt) return { ok: false, reason: "sent" };
  const member = await staffMemberByTelegram(telegramId);
  return {
    ok: true,
    draft: row.draft,
    number: row.number,
    complaintBody: row.complaintBody,
    complaintLang: row.complaintLang === "ru" ? "ru" : "uz",
    companyId: row.companyId,
    lang: member?.lang ?? "uz",
  };
}

/** «Отмена»: черновик больше не нужен, кнопки с карточки снимает бот. */
export async function cancelStaffDraft(draftId: string, telegramId: number): Promise<StaffDraftAccess> {
  const access = await staffDraftFor(draftId, telegramId);
  if (!access.ok) return access;
  await getDb().delete(d).where(and(eq(d.id, draftId), isNull(d.sentAt)));
  await track({
    name: "staff_draft_cancelled",
    anonId: `member:${access.draft.memberId}`,
    source: "bot",
    props: { complaint_id: access.draft.complaintId, company_id: access.companyId },
  });
  return access;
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
