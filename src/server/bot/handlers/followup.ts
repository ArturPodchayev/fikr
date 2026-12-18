import "server-only";
import { InlineKeyboard } from "grammy";
import { createRegulatorAppeal, markAppealSent } from "@/server/complaints/appeal";
import { ComplaintError } from "@/server/complaints/errors";
import { requestScheduledAppeal } from "@/server/complaints/scheduled-appeal";
import { addAuthorClarification } from "@/server/complaints/clarify";
import { recordRating, recordResolution } from "@/server/complaints/resolution";
import { encodeCallback } from "../callbacks";
import type { BotContext } from "../context";
import { ratingKeyboard } from "../keyboards";
import { showTyping, Status } from "../status";
import { requireUser } from "./intake";

/** Ошибки прав показываем всплывашкой, остальные пробрасываем. */
async function guard(ctx: BotContext, action: () => Promise<void>): Promise<void> {
  try {
    await action();
  } catch (error) {
    if (error instanceof ComplaintError) {
      await ctx
        .answerCallbackQuery({
          text: error.code === "not_author" ? ctx.t("response.notAuthor") : ctx.t("error.generic"),
          show_alert: true,
        })
        .catch(() => undefined);
      return;
    }
    throw error;
  }
}

/**
 * Дописывает строку к сообщению с кнопкой — одна карточка вместо цепочки сообщений.
 * Если править нельзя (старое сообщение), шлём строку отдельно.
 */
async function extendCard(
  ctx: BotContext,
  line: string,
  replyMarkup?: InlineKeyboard,
  replaceLine?: string,
): Promise<void> {
  const msg = ctx.callbackQuery?.message;
  const base = msg && "text" in msg && msg.text ? msg.text : null;
  if (base) {
    const text = replaceLine && base.endsWith(replaceLine)
      ? `${base.slice(0, -replaceLine.length)}${line}`
      : `${base}\n\n${line}`;
    try {
      await ctx.editMessageText(text, { reply_markup: replyMarkup, link_preview_options: { is_disabled: true } });
      return;
    } catch {
      // ниже — запасной путь
    }
  }
  await ctx.editMessageReplyMarkup().catch(() => undefined);
  await ctx.reply(line, { reply_markup: replyMarkup });
}

/** «Помогло?» Да → оценка 1–5 в той же карточке. Нет → просим одну фразу для банка. */
export async function onResolve(ctx: BotContext, complaintId: string, resolved: boolean): Promise<void> {
  if (!(await requireUser(ctx))) return void (await ctx.answerCallbackQuery());
  await guard(ctx, async () => {
    await recordResolution({ complaintId, userId: ctx.user!.id, resolved, source: "bot" });
    await ctx.answerCallbackQuery();
    if (resolved) {
      await extendCard(ctx, ctx.t("response.rateAsk"), ratingKeyboard(complaintId));
      return;
    }
    ctx.session.step = "clarify";
    ctx.session.clarifyComplaintId = complaintId;
    await extendCard(ctx, ctx.t("response.whatsWrong"));
  });
}

export async function onRate(ctx: BotContext, complaintId: string, rating: number): Promise<void> {
  if (!(await requireUser(ctx))) return void (await ctx.answerCallbackQuery());
  await guard(ctx, async () => {
    await recordRating({ complaintId, userId: ctx.user!.id, rating, source: "bot" });
    await ctx.answerCallbackQuery();
    await extendCard(
      ctx,
      ctx.t("response.rateThanks", { stars: "⭐".repeat(rating) }),
      undefined,
      ctx.t("response.rateAsk"),
    );
  });
}

/** Шаг clarify: фраза «что не так» уходит банку, жалоба остаётся «не решено». */
export async function handleClarification(ctx: BotContext, text: string): Promise<void> {
  const complaintId = ctx.session.clarifyComplaintId;
  ctx.session.step = "idle";
  ctx.session.clarifyComplaintId = undefined;
  if (!complaintId || !(await requireUser(ctx))) return;
  try {
    const { companyName, masked } = await addAuthorClarification({
      complaintId,
      userId: ctx.user!.id,
      text,
      source: "bot",
    });
    const lines = [ctx.t("response.clarificationSent", { company: companyName })];
    if (masked) lines.push(ctx.t("card.masked"));
    await ctx.reply(lines.join("\n"));
  } catch (error) {
    if (error instanceof ComplaintError) {
      await ctx.reply(error.code === "not_author" ? ctx.t("response.notAuthor") : ctx.t("error.generic"));
      return;
    }
    throw error;
  }
}

export async function onAppeal(ctx: BotContext, complaintId: string): Promise<void> {
  if (!(await requireUser(ctx))) return void (await ctx.answerCallbackQuery());
  await guard(ctx, async () => {
    await ctx.answerCallbackQuery();
    await ctx.editMessageReplyMarkup().catch(() => undefined);
    showTyping(ctx);
    const status = await Status.start(ctx, ctx.t("appeal.generating"));

    const appeal = await createRegulatorAppeal({
      complaintId,
      userId: ctx.user!.id,
      lang: ctx.lang,
      source: "bot",
    });
    await status.update(
      ctx.t("appeal.ready", { regulator: ctx.t(`appeal.regulator.${appeal.regulator}`) }),
    );
    // Текст обращения — отдельным сообщением, чтобы его было удобно скопировать целиком.
    await ctx.reply(appeal.text, {
      reply_markup: new InlineKeyboard().text(
        ctx.t("btn.appealSent"),
        encodeCallback({ kind: "appealSent", appealId: appeal.appealId }),
      ),
    });
  });
}

/** «Отправить в ЦБ через 3 дня, если банк не ответит» — после публикации. */
export async function onAppealSchedule(ctx: BotContext, complaintId: string): Promise<void> {
  if (!(await requireUser(ctx))) return void (await ctx.answerCallbackQuery());
  await guard(ctx, async () => {
    const { companyName, dueAt } = await requestScheduledAppeal({
      complaintId,
      userId: ctx.user!.id,
      source: "bot",
    });
    await ctx.answerCallbackQuery();
    await ctx.editMessageReplyMarkup().catch(() => undefined);
    await ctx.reply(
      ctx.t("appeal.scheduled", {
        company: companyName,
        date: dueAt.toLocaleDateString(ctx.lang === "ru" ? "ru-RU" : "uz-UZ", {
          timeZone: "Asia/Tashkent",
          day: "numeric",
          month: "long",
        }),
      }),
    );
  });
}

export async function onAppealLater(ctx: BotContext): Promise<void> {
  await ctx.answerCallbackQuery();
  await ctx.editMessageReplyMarkup().catch(() => undefined);
}

export async function onAppealSent(ctx: BotContext, appealId: string): Promise<void> {
  if (!(await requireUser(ctx))) return void (await ctx.answerCallbackQuery());
  await guard(ctx, async () => {
    await markAppealSent({ appealId, userId: ctx.user!.id, source: "bot" });
    await ctx.answerCallbackQuery();
    await ctx.editMessageReplyMarkup().catch(() => undefined);
    await ctx.reply(ctx.t("appeal.sentThanks"));
  });
}
