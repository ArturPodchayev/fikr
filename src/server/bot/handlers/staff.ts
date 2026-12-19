import "server-only";
import { Composer, InlineKeyboard } from "grammy";
import { track } from "@/server/analytics";
import {
  cancelStaffDraft,
  reviseStaffDraft,
  sendStaffDraft,
  setDraftMessages,
  staffDraftFor,
  staffDraftIdByReply,
  staffTargetFor,
  startAiDraft,
  startOwnDraft,
  renderStaffCard,
  staffKeyboard,
  STAFF_REPLY_MAX,
  STAFF_REPLY_MIN,
  type StaffDraftAccess,
  type StaffStart,
} from "@/server/complaints/staff-reply";
import { setStaffNotify, staffMemberByTelegram } from "@/server/complaints/staff-members";
import { getSpeechToText } from "@/server/stt";
import { decodeCallback, encodeCallback } from "../callbacks";
import type { BotContext } from "../context";
import { runInBackground } from "../background";
import { botLog } from "../errors";
import { downloadTelegramFile } from "../files";
import { Status, showTyping } from "../status";

/**
 * Сотрудник компании отвечает на отзыв из Telegram. Стоит до онбординга:
 * сотруднику не нужен аккаунт клиента. Права — в сервисах (staffTargetFor,
 * staffDraftFor), бот их не проверяет сам.
 */
export const staff = new Composer<BotContext>();

/** «Ответить» ждёт текст или голосовое полчаса — дальше сообщение снова обычное. */
const AWAIT_TTL_MS = 30 * 60_000;
const MAX_VOICE_SECONDS = 300;

async function refuse(ctx: BotContext, access: Extract<StaffDraftAccess, { ok: false }>): Promise<void> {
  await ctx.reply(ctx.t(access.reason === "sent" ? "staff.alreadySent" : "staff.forbidden"));
}

/** Карточка черновика с чек-листом: единственный путь к публикации. */
async function showDraft(ctx: BotContext, start: Extract<StaffStart, { ok: true }>, status?: Status): Promise<void> {
  const text = renderStaffCard(ctx.t, {
    number: start.number,
    text: start.text,
    fromAi: start.fromAi,
    check: start.check,
  });
  const extra = { reply_markup: staffKeyboard(ctx.t, start.draftId, start.number, start.lang) };
  if (status) {
    await status.update(text, extra);
    if (status.id !== null) await setDraftMessages(start.draftId, { cardMessageId: status.id });
    return;
  }
  const card = await ctx.reply(text, { ...extra, link_preview_options: { is_disabled: true } });
  await setDraftMessages(start.draftId, { cardMessageId: card.message_id });
}

async function refuseStart(ctx: BotContext, start: Extract<StaffStart, { ok: false }>, status?: Status): Promise<void> {
  const key =
    start.reason === "no_draft"
      ? "staff.alert.noDraft"
      : start.reason === "answered"
        ? "staff.alert.answered"
        : "staff.forbidden";
  if (status) await status.update(ctx.t(key));
  else await ctx.reply(ctx.t(key));
}

export async function onStaffSend(ctx: BotContext, draftId: string): Promise<void> {
  await ctx.answerCallbackQuery();
  if (!ctx.from) return;
  const result = await sendStaffDraft(draftId, ctx.from.id);
  if (!result.ok) return refuse(ctx, result);
  ctx.session.staffReplyTo = undefined;
  await ctx.editMessageReplyMarkup().catch(() => undefined);
  await ctx.reply(ctx.t("staff.sent", { number: result.number }));
}

export async function onStaffEdit(ctx: BotContext, draftId: string): Promise<void> {
  await ctx.answerCallbackQuery();
  if (!ctx.from) return;
  const access = await staffDraftFor(draftId, ctx.from.id);
  if (!access.ok) return refuse(ctx, access);
  // Ждём новый текст и как ответ на подсказку, и просто следующим сообщением.
  ctx.session.staffReplyTo = { complaintId: access.draft.complaintId, at: Date.now() };
  const prompt = await ctx.reply(ctx.t("staff.editPrompt"), {
    reply_markup: { force_reply: true, input_field_placeholder: `#${access.number}` },
  });
  await setDraftMessages(draftId, { promptMessageId: prompt.message_id });
}

export async function onStaffCancel(ctx: BotContext, draftId: string): Promise<void> {
  await ctx.answerCallbackQuery();
  if (!ctx.from) return;
  const access = await cancelStaffDraft(draftId, ctx.from.id);
  if (!access.ok) return refuse(ctx, access);
  ctx.session.staffReplyTo = undefined;
  await ctx.editMessageReplyMarkup().catch(() => undefined);
  await ctx.reply(ctx.t("staff.alert.cancelled"));
}

/** «✍️ Ответить» под уведомлением: ждём текст или голосовое сотрудника. */
export async function onStaffReply(ctx: BotContext, complaintId: string): Promise<void> {
  await ctx.answerCallbackQuery();
  if (!ctx.from) return;
  const target = await staffTargetFor(complaintId, ctx.from.id);
  if ("ok" in target) {
    await ctx.reply(ctx.t("staff.forbidden"));
    return;
  }
  ctx.session.staffReplyTo = { complaintId, at: Date.now() };
  await ctx.reply(ctx.t("staff.alert.replyPrompt", { number: target.number }));
}

/** «🤖 AI-черновик»: LLM может не уложиться в ответ webhook — считаем в фоне. */
export async function onStaffAiDraft(ctx: BotContext, complaintId: string): Promise<void> {
  await ctx.answerCallbackQuery();
  if (!ctx.from) return;
  const telegramId = ctx.from.id;
  const status = await Status.start(ctx, ctx.t("staff.alert.drafting"));
  await runInBackground(ctx, "staff ai draft", async () => {
    showTyping(ctx);
    const start = await startAiDraft(complaintId, telegramId);
    if (!start.ok) return refuseStart(ctx, start, status);
    ctx.session.staffReplyTo = undefined;
    await showDraft(ctx, start, status);
  });
}

/** Свой текст сотрудника: и первый ответ, и правка уже показанного черновика. */
export async function onStaffText(ctx: BotContext, text: string, draftId?: string): Promise<void> {
  if (!ctx.from || !ctx.chat) return;
  const body = text.trim();
  if (body.length < STAFF_REPLY_MIN || body.length > STAFF_REPLY_MAX) {
    await ctx.reply(ctx.t("staff.tooShort"));
    return;
  }
  const status = await Status.start(ctx, ctx.t("staff.checking"));
  if (draftId) {
    const result = await reviseStaffDraft(draftId, ctx.from.id, body);
    if (!result.ok) {
      await status.remove();
      return refuse(ctx, result);
    }
    // Старая карточка больше не актуальна — снимаем с неё кнопки.
    if (result.draft.cardMessageId) {
      await ctx.api.editMessageReplyMarkup(ctx.chat.id, result.draft.cardMessageId).catch(() => undefined);
    }
    ctx.session.staffReplyTo = undefined;
    await showDraft(
      ctx,
      { ok: true, draftId, number: result.number, text: body, fromAi: false, check: result.check ?? null, lang: result.lang },
      status,
    );
    return;
  }

  const complaintId = ctx.session.staffReplyTo?.complaintId;
  if (!complaintId) {
    await status.remove();
    return;
  }
  const start = await startOwnDraft(complaintId, ctx.from.id, body);
  if (!start.ok) {
    await status.remove();
    return refuseStart(ctx, start);
  }
  ctx.session.staffReplyTo = undefined;
  await showDraft(ctx, start, status);
}

/** Голосовой ответ сотрудника: Kotib STT, дальше тот же чек-лист. */
export async function onStaffVoice(
  ctx: BotContext,
  voice: { file_id: string; duration: number; mime_type?: string },
  complaintId: string,
): Promise<void> {
  if (voice.duration > MAX_VOICE_SECONDS) {
    await ctx.reply(ctx.t("intake.voiceTooLong", { max: MAX_VOICE_SECONDS / 60 }));
    return;
  }
  const stt = getSpeechToText();
  if (!stt) {
    await ctx.reply(ctx.t("intake.voiceUnavailable"));
    return;
  }
  const telegramId = ctx.from!.id;
  const status = await Status.start(ctx, ctx.t("staff.alert.transcribing"));
  await runInBackground(ctx, "staff voice", async () => {
    showTyping(ctx);
    let text: string;
    try {
      const file = await ctx.api.getFile(voice.file_id);
      const bytes = await downloadTelegramFile(file.file_path!);
      const result = await stt.transcribe({
        audio: bytes,
        contentType: voice.mime_type ?? "audio/ogg",
        languageHint: ctx.lang,
      });
      text = result.text.trim();
    } catch (error) {
      botLog(ctx, "staff voice failed", error);
      await status.update(ctx.t("staff.alert.voiceFailed"));
      return;
    }
    if (text.length < STAFF_REPLY_MIN) {
      await status.update(ctx.t("staff.tooShort"));
      return;
    }
    const start = await startOwnDraft(complaintId, telegramId, text);
    if (!start.ok) return refuseStart(ctx, start, status);
    ctx.session.staffReplyTo = undefined;
    await track({
      name: "staff_voice_transcribed",
      anonId: `member:${telegramId}`,
      source: "bot",
      props: { complaint_id: complaintId, seconds: voice.duration },
    });
    await showDraft(ctx, start, status);
  });
}

/** `/notify` — состояние, `/notify off` и `/notify on` — переключение. */
export async function onNotifyCommand(ctx: BotContext, arg: string): Promise<void> {
  if (!ctx.from) return;
  const member = await staffMemberByTelegram(ctx.from.id);
  if (!member) {
    await ctx.reply(ctx.t("staff.notify.notStaff"));
    return;
  }
  const wanted = /^(off|0|no|yo'q|нет|выкл)/i.test(arg) ? false : /^(on|1|yes|ha|да|вкл)/i.test(arg) ? true : null;
  if (wanted === null) {
    const on = !member.notifyOff;
    await ctx.reply(ctx.t("staff.notify.state", { state: ctx.t(on ? "staff.notify.stateOn" : "staff.notify.stateOff") }), {
      reply_markup: new InlineKeyboard().text(
        ctx.t(on ? "btn.notifyOff" : "btn.notifyOn"),
        encodeCallback({ kind: "staffNotify", on: !on }),
      ),
    });
    return;
  }
  await applyNotify(ctx, member.id, wanted);
}

export async function onStaffNotify(ctx: BotContext, on: boolean): Promise<void> {
  await ctx.answerCallbackQuery();
  if (!ctx.from) return;
  const member = await staffMemberByTelegram(ctx.from.id);
  if (!member) return void (await ctx.reply(ctx.t("staff.notify.notStaff")));
  await ctx.editMessageReplyMarkup().catch(() => undefined);
  await applyNotify(ctx, member.id, on);
}

async function applyNotify(ctx: BotContext, memberId: string, on: boolean): Promise<void> {
  await setStaffNotify(memberId, on);
  await track({
    name: on ? "staff_notify_on" : "staff_notify_off",
    anonId: `member:${memberId}`,
    source: "bot",
  });
  await ctx.reply(ctx.t(on ? "staff.notify.on" : "staff.notify.off"));
}

staff.command("notify", (ctx) => onNotifyCommand(ctx, ctx.match.trim()));

staff.on("callback_query:data", async (ctx, next) => {
  const cb = decodeCallback(ctx.callbackQuery.data);
  if (cb?.kind === "staffSend") return onStaffSend(ctx, cb.draftId);
  if (cb?.kind === "staffEdit") return onStaffEdit(ctx, cb.draftId);
  if (cb?.kind === "staffCancel") return onStaffCancel(ctx, cb.draftId);
  if (cb?.kind === "staffReply") return onStaffReply(ctx, cb.complaintId);
  if (cb?.kind === "staffAiDraft") return onStaffAiDraft(ctx, cb.complaintId);
  if (cb?.kind === "staffNotify") return onStaffNotify(ctx, cb.on);
  return next();
});

/** Ждём ли сейчас ответ сотрудника. Просроченное ожидание не перехватывает сообщение. */
export function awaitedComplaintId(ctx: BotContext): string | null {
  const pending = ctx.session.staffReplyTo;
  if (!pending) return null;
  if (Date.now() - pending.at > AWAIT_TTL_MS) {
    ctx.session.staffReplyTo = undefined;
    return null;
  }
  return pending.complaintId;
}

// Ответ (reply) на карточку черновика или на подсказку «Изменить» — новый текст ответа.
staff.on("message:text", async (ctx, next) => {
  if (ctx.message.text.startsWith("/")) return next();
  const replyTo = ctx.message.reply_to_message;
  if (replyTo && ctx.chat) {
    const draftId = await staffDraftIdByReply(ctx.chat.id, replyTo.message_id);
    if (draftId) return onStaffText(ctx, ctx.message.text, draftId);
  }
  if (!awaitedComplaintId(ctx)) return next();
  return onStaffText(ctx, ctx.message.text);
});

staff.on(["message:voice", "message:audio"], async (ctx, next) => {
  const complaintId = awaitedComplaintId(ctx);
  if (!complaintId) return next();
  const voice = ctx.message.voice ?? ctx.message.audio;
  if (!voice) return next();
  return onStaffVoice(ctx, voice, complaintId);
});
