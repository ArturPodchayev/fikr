import "server-only";
import { InlineKeyboard } from "grammy";
import { createRegulatorAppeal, markAppealSent } from "@/server/complaints/appeal";
import { ComplaintError } from "@/server/complaints/errors";
import { requestScheduledAppeal } from "@/server/complaints/scheduled-appeal";
import { recordRating, recordResolution } from "@/server/complaints/resolution";
import { encodeCallback } from "../callbacks";
import type { BotContext } from "../context";
import { ratingKeyboard } from "../keyboards";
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

export async function onResolve(ctx: BotContext, complaintId: string, resolved: boolean): Promise<void> {
  if (!(await requireUser(ctx))) return void (await ctx.answerCallbackQuery());
  await guard(ctx, async () => {
    await recordResolution({ complaintId, userId: ctx.user!.id, resolved, source: "bot" });
    await ctx.answerCallbackQuery();
    await ctx.editMessageReplyMarkup().catch(() => undefined);
    if (resolved) {
      await ctx.reply(ctx.t("response.rateAsk"), { reply_markup: ratingKeyboard(complaintId) });
    } else {
      // Оценить ответ можно и без решения: «ответили, но не помогли».
      await ctx.reply(`${ctx.t("response.notResolvedAck")}\n\n${ctx.t("response.rateAsk")}`, {
        reply_markup: ratingKeyboard(complaintId),
      });
    }
  });
}

export async function onRate(ctx: BotContext, complaintId: string, rating: number): Promise<void> {
  if (!(await requireUser(ctx))) return void (await ctx.answerCallbackQuery());
  await guard(ctx, async () => {
    await recordRating({ complaintId, userId: ctx.user!.id, rating, source: "bot" });
    await ctx.answerCallbackQuery();
    await ctx.editMessageReplyMarkup().catch(() => undefined);
    await ctx.reply(ctx.t("response.rateThanks"));
  });
}

export async function onAppeal(ctx: BotContext, complaintId: string): Promise<void> {
  if (!(await requireUser(ctx))) return void (await ctx.answerCallbackQuery());
  await guard(ctx, async () => {
    await ctx.answerCallbackQuery();
    await ctx.editMessageReplyMarkup().catch(() => undefined);
    await ctx.replyWithChatAction("typing");
    const status = await ctx.reply(ctx.t("appeal.generating"));

    const appeal = await createRegulatorAppeal({
      complaintId,
      userId: ctx.user!.id,
      lang: ctx.lang,
      source: "bot",
    });
    await ctx.api.deleteMessage(status.chat.id, status.message_id).catch(() => undefined);

    await ctx.reply(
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
