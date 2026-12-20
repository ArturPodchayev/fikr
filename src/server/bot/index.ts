import "server-only";
import { Bot, session } from "grammy";
import { requireEnv } from "@/env";
import { findUserByTelegramId } from "@/server/identity";
import { decodeCallback } from "./callbacks";
import { initialSession, type BotContext } from "./context";
import { askContact, askLanguage, onboarding, onLanguageChosen, showMenu } from "./handlers/onboarding";
import { offerOverdueAppeals, onPromiseAnswer, showApp, showMyComplaints, showOffer } from "./handlers/my";
import { onMeToo, showNow } from "./handlers/now";
import { sendLoginLink } from "./handlers/login";
import { staff } from "./handlers/staff";
import { floodCheck } from "./limits";
import { track } from "@/server/analytics";
import {
  askProblem,
  handlePhoto,
  handleText,
  handleVoice,
  onCancel,
  onChangeCompany,
  onPickCompany,
  onPickIssuer,
  onOfferAccept,
  onPublish,
  onRetry,
  onResumeDraft,
  onRestartDraft,
  onChangeTopic,
  onPickTopic,
  onStartTopic,
  onEditText,
  onOtherCompany,
  onTranscriptOk,
  requireUser,
} from "./handlers/intake";
import { onAppeal, onAppealLater, onAppealSchedule, onAppealSent, onRate, onResolve } from "./handlers/followup";
import { botT, DEFAULT_BOT_LANG, isBotLang, menuLabels } from "./i18n";
import { PostgresSessionStorage } from "./session-storage";
import { onInlineQuery } from "./handlers/share";
import { botLog, newRequestId, replyWithRetry } from "./errors";
import { showTyping } from "./status";
import type { SessionData } from "./context";

/**
 * Telegram-бот fikr.uz. Состояние — только в Postgres (сессии grammY),
 * поэтому один и тот же код работает и через webhook на Vercel, и через
 * long polling на ВМ (npm run bot:dev).
 */
function createBot(): Bot<BotContext> {
  const bot = new Bot<BotContext>(requireEnv("TELEGRAM_BOT_TOKEN"));

  // Пользовательские сценарии — только в личке. Группы позже используем для алертов компаниям.
  bot.drop((ctx) => ctx.chat?.type !== undefined && ctx.chat.type !== "private");

  // «Печатает…» на каждый входящий шаг — сразу, до запросов в БД и к AI.
  bot.use(async (ctx, next) => {
    ctx.requestId = newRequestId();
    if (ctx.message || ctx.callbackQuery) showTyping(ctx as BotContext);
    await next();
  });

  // Inline-режим («Поделиться»): без сессии и БД-пользователя — только публичные данные.
  bot.on("inline_query", (ctx) => onInlineQuery(ctx));

  bot.use(
    session<SessionData, BotContext>({
      initial: initialSession,
      storage: new PostgresSessionStorage<SessionData>(),
      getSessionKey: (ctx) => (ctx.from ? `tg:${ctx.from.id}` : undefined),
    }),
  );

  // Пользователь и язык: язык сессии → язык профиля → узбекский (язык Telegram не смотрим).
  bot.use(async (ctx, next) => {
    ctx.user = ctx.from ? ((await findUserByTelegramId(ctx.from.id)) ?? null) : null;
    const lang = ctx.session.lang ?? (isBotLang(ctx.user?.lang) ? ctx.user.lang : undefined);
    ctx.lang = lang ?? DEFAULT_BOT_LANG;
    ctx.t = botT(ctx.lang);
    await next();
    // «Молчит 3 дня» — при любом взаимодействии подтверждённого пользователя.
    await offerOverdueAppeals(ctx).catch((error) =>
      botLog(ctx, "overdue check failed", error),
    );
  });

  // Антифлуд: сверх 20 сообщений в минуту — одно вежливое предупреждение, дальше тишина.
  bot.use(async (ctx, next) => {
    if (!ctx.message) return next();
    const verdict = floodCheck(ctx.session, Date.now());
    if (verdict === "ok") return next();
    if (verdict === "warn") {
      await track({ name: "bot_flood_limited", userId: ctx.user?.id, anonId: ctx.from ? `tg:${ctx.from.id}` : undefined, source: "bot" });
      await ctx.reply(ctx.t("limits.flood"));
    }
  });

  // Ответы сотрудников компаний — до онбординга клиента.
  bot.use(staff);
  bot.use(onboarding);

  bot.command("new", async (ctx) => {
    if (await requireUser(ctx)) await askProblem(ctx);
  });
  bot.command("my", showMyComplaints);
  bot.command("now", showNow);
  bot.command("app", showApp);
  bot.command("help", showMenu);
  bot.command("login", sendLoginLink);
  bot.command("offer", showOffer);

  bot.on("message:voice", handleVoice);
  bot.on("message:audio", handleVoice);
  bot.on("message:video_note", handleVoice);
  bot.on("message:photo", handlePhoto);

  // Кнопки меню понимаем на обоих языках — пользователь мог сменить язык.
  const menu = {
    new: new Set(menuLabels("new")),
    my: new Set(menuLabels("my")),
    now: new Set(menuLabels("now")),
    language: new Set(menuLabels("language")),
  };
  bot.on("message:text", async (ctx) => {
    const text = ctx.message.text.trim();
    if (ctx.message.forward_origin) return handleText(ctx, text, { forwarded: true });
    if (text.startsWith("/")) return ctx.user ? showMenu(ctx) : askContact(ctx, Boolean(ctx.session.pending));
    if (menu.new.has(text)) return (await requireUser(ctx)) ? askProblem(ctx) : undefined;
    if (menu.my.has(text)) return showMyComplaints(ctx);
    if (menu.now.has(text)) return showNow(ctx);
    if (menu.language.has(text)) return askLanguage(ctx);
    // Неподтверждённый пользователь: жалобу сохраняем и просим контакт (см. holdForVerification).
    // Набранный вручную номер не подтверждает владение — нужен контакт кнопкой.
    return handleText(ctx, text);
  });

  bot.on("callback_query:data", async (ctx) => {
    const cb = decodeCallback(ctx.callbackQuery.data);
    if (!cb) return void (await ctx.answerCallbackQuery());
    switch (cb.kind) {
      case "lang":
        return onLanguageChosen(ctx, cb.lang);
      case "retry":
        return onRetry(ctx);
      case "resumeDraft":
        return onResumeDraft(ctx);
      case "restartDraft":
        return onRestartDraft(ctx);
      case "myComplaints":
        await ctx.answerCallbackQuery();
        return showMyComplaints(ctx);
      case "changeTopic":
        return onChangeTopic(ctx);
      case "pickTopic":
        return onPickTopic(ctx, cb.slug);
      case "startTopic":
        return onStartTopic(ctx, cb.slug);
      case "editText":
        return onEditText(ctx);
      case "transcriptOk":
        return onTranscriptOk(ctx);
      case "otherCompany":
        return onOtherCompany(ctx);
      case "newComplaint":
        await ctx.answerCallbackQuery();
        return (await requireUser(ctx)) ? askProblem(ctx) : undefined;
      case "publish":
        return onPublish(ctx);
      case "offerAccept":
        return onOfferAccept(ctx);
      case "changeCompany":
        return onChangeCompany(ctx);
      case "pickCompany":
        return onPickCompany(ctx, cb.slug);
      case "pickIssuer":
        return onPickIssuer(ctx, cb.slug);
      case "cancel":
        return onCancel(ctx);
      case "resolve":
        return onResolve(ctx, cb.complaintId, cb.resolved);
      case "rate":
        return onRate(ctx, cb.complaintId, cb.rating);
      case "appeal":
        return onAppeal(ctx, cb.complaintId);
      case "appealLater":
        return onAppealLater(ctx);
      case "appealSent":
        return onAppealSent(ctx, cb.appealId);
      case "appealSchedule":
        return onAppealSchedule(ctx, cb.complaintId);
      case "appealScheduleNo":
        return onAppealLater(ctx);
      case "meToo":
        return onMeToo(ctx, cb.incidentId);
      case "promise":
        return onPromiseAnswer(ctx, cb.messageId, cb.kept);
    }
  });

  bot.catch((err) => replyWithRetry(err.ctx, `update ${err.ctx.update.update_id}`, err.error));

  return bot;
}

let bot: Bot<BotContext> | undefined;

export function getBot(): Bot<BotContext> {
  bot ??= createBot();
  return bot;
}
