import "server-only";
import { Composer } from "grammy";
import {
  reviseStaffDraft,
  sendStaffDraft,
  setDraftMessages,
  staffDraftFor,
  staffDraftIdByReply,
  renderStaffCard,
  staffKeyboard,
  STAFF_REPLY_MAX,
  STAFF_REPLY_MIN,
  type StaffDraftAccess,
} from "@/server/complaints/staff-reply";
import { decodeCallback } from "../callbacks";
import type { BotContext } from "../context";

/**
 * Сотрудник компании отвечает на жалобу из Telegram. Стоит до онбординга:
 * сотруднику не нужен аккаунт клиента. Права — в сервисе (staffDraftFor).
 */
export const staff = new Composer<BotContext>();

async function refuse(ctx: BotContext, access: Extract<StaffDraftAccess, { ok: false }>): Promise<void> {
  await ctx.reply(ctx.t(access.reason === "sent" ? "staff.alreadySent" : "staff.forbidden"));
}

export async function onStaffSend(ctx: BotContext, draftId: string): Promise<void> {
  await ctx.answerCallbackQuery();
  if (!ctx.from) return;
  const result = await sendStaffDraft(draftId, ctx.from.id);
  if (!result.ok) return refuse(ctx, result);
  await ctx.editMessageReplyMarkup().catch(() => undefined);
  await ctx.reply(ctx.t("staff.sent", { number: result.number }));
}

export async function onStaffEdit(ctx: BotContext, draftId: string): Promise<void> {
  await ctx.answerCallbackQuery();
  if (!ctx.from) return;
  const access = await staffDraftFor(draftId, ctx.from.id);
  if (!access.ok) return refuse(ctx, access);
  const prompt = await ctx.reply(ctx.t("staff.editPrompt"), {
    reply_markup: { force_reply: true, input_field_placeholder: `#${access.number}` },
  });
  await setDraftMessages(draftId, { promptMessageId: prompt.message_id });
}

export async function onStaffText(ctx: BotContext, draftId: string, text: string): Promise<void> {
  if (!ctx.from || !ctx.chat) return;
  const body = text.trim();
  if (body.length < STAFF_REPLY_MIN || body.length > STAFF_REPLY_MAX) {
    await ctx.reply(ctx.t("staff.tooShort"));
    return;
  }
  const result = await reviseStaffDraft(draftId, ctx.from.id, body);
  if (!result.ok) return refuse(ctx, result);
  // Старая карточка больше не актуальна — снимаем с неё кнопки.
  if (result.draft.cardMessageId) {
    await ctx.api.editMessageReplyMarkup(ctx.chat.id, result.draft.cardMessageId).catch(() => undefined);
  }
  const card = await ctx.reply(
    renderStaffCard(ctx.t, { number: result.number, text: body, fromAi: false, check: result.check ?? null }),
    { reply_markup: staffKeyboard(ctx.t, draftId, result.number), link_preview_options: { is_disabled: true } },
  );
  await setDraftMessages(draftId, { cardMessageId: card.message_id });
}

staff.on("callback_query:data", async (ctx, next) => {
  const cb = decodeCallback(ctx.callbackQuery.data);
  if (cb?.kind === "staffSend") return onStaffSend(ctx, cb.draftId);
  if (cb?.kind === "staffEdit") return onStaffEdit(ctx, cb.draftId);
  return next();
});

// Ответ (reply) на карточку черновика или на подсказку «Править» — новый текст ответа.
staff.on("message:text", async (ctx, next) => {
  const replyTo = ctx.message.reply_to_message;
  if (!replyTo || !ctx.chat) return next();
  const draftId = await staffDraftIdByReply(ctx.chat.id, replyTo.message_id);
  if (!draftId) return next();
  return onStaffText(ctx, draftId, ctx.message.text);
});
