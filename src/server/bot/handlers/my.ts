import "server-only";
import { InlineKeyboard } from "grammy";
import { regulatorFor } from "@/server/ai/appeal";
import { track } from "@/server/analytics";
import { daysSince } from "@/server/complaints/overdue";
import { answerPromise, listDuePromises } from "@/server/complaints/promises";
import { listUserComplaints, takeOverdueForAppeal } from "@/server/complaints/queries";
import { appUrl, complaintUrl, offerUrl } from "@/lib/urls";
import { OFFER_VERSION } from "@/server/offer/document";
import { encodeCallback } from "../callbacks";
import { miniAppUrl } from "../commands";
import { formatIncidentDate } from "../card";
import type { BotContext } from "../context";
import { formatDuration } from "../i18n";
import { requireUser } from "./intake";

const OVERDUE_CHECK_INTERVAL_MS = 10 * 60_000;

/**
 * «Молчит 3 дня» — предлагаем готовое обращение к регулятору.
 * Проверяется при любом взаимодействии (не чаще раза в 10 минут) и при открытии «Мои жалобы».
 */
export async function offerOverdueAppeals(ctx: BotContext, force = false): Promise<void> {
  if (!ctx.user?.verifiedAt) return;
  const last = ctx.session.overdueCheckedAt ?? 0;
  if (!force && Date.now() - last < OVERDUE_CHECK_INTERVAL_MS) return;
  ctx.session.overdueCheckedAt = Date.now();

  const overdue = await takeOverdueForAppeal(ctx.user.id);
  for (const c of overdue) {
    const regulator = ctx.t(`appeal.regulator.${regulatorFor(c.category)}`);
    const keyboard = new InlineKeyboard()
      .text(ctx.t("btn.appealYes"), encodeCallback({ kind: "appeal", complaintId: c.id }))
      .text(ctx.t("btn.appealLater"), encodeCallback({ kind: "appealLater", complaintId: c.id }));
    await ctx.reply(
      ctx.t("appeal.offer", {
        company: c.companyName,
        number: c.number,
        days: daysSince(c.createdAt),
        regulator,
      }),
      { reply_markup: keyboard },
    );
    await track({
      name: "appeal_offered",
      userId: ctx.user.id,
      source: "bot",
      props: { complaint_id: c.id, days_silent: daysSince(c.createdAt) },
    });
  }
  await askDuePromises(ctx, force);
}

/**
 * «Выполнили?» по обещаниям с вышедшим сроком. При случайном контакте — один раз
 * на обещание; в «Мои жалобы» (force) — пока автор не ответит.
 */
export async function askDuePromises(ctx: BotContext, force = false): Promise<void> {
  if (!ctx.user) return;
  const asked = new Set(ctx.session.promiseAsked ?? []);
  const due = (await listDuePromises(ctx.user.id)).filter((p) => force || !asked.has(p.messageId));
  for (const p of due) {
    const keyboard = new InlineKeyboard()
      .text(ctx.t("btn.promiseKept"), encodeCallback({ kind: "promise", messageId: p.messageId, kept: true }))
      .text(ctx.t("btn.promiseBroken"), encodeCallback({ kind: "promise", messageId: p.messageId, kept: false }));
    await ctx.reply(
      ctx.t("promise.ask", {
        company: p.companyName,
        number: p.number,
        date: formatIncidentDate(p.promisedUntil, ctx.lang),
      }),
      { reply_markup: keyboard },
    );
    asked.add(p.messageId);
  }
  if (due.length) ctx.session.promiseAsked = [...asked].slice(-50);
}

export async function onPromiseAnswer(ctx: BotContext, messageId: string, kept: boolean): Promise<void> {
  await ctx.answerCallbackQuery();
  if (!ctx.user) return;
  const result = await answerPromise({ userId: ctx.user.id, messageId, kept, source: "bot" });
  await ctx.editMessageReplyMarkup().catch(() => undefined);
  if (!result.ok) {
    await ctx.reply(ctx.t("promise.notAllowed"));
    return;
  }
  await ctx.reply(ctx.t(kept ? "promise.thanksKept" : "promise.thanksBroken", { company: result.companyName }));
}

export async function showMyComplaints(ctx: BotContext): Promise<void> {
  if (!(await requireUser(ctx))) return;
  const rows = await listUserComplaints(ctx.user!.id);
  await track({ name: "my_complaints_opened", userId: ctx.user!.id, source: "bot", props: { count: rows.length } });

  if (!rows.length) {
    await ctx.reply(ctx.t("my.empty"));
  } else {
    const now = Date.now();
    const items = rows.map((r) => {
      const timer = r.firstResponseAt
        ? ctx.t("my.answeredIn", {
            time: formatDuration(ctx.t, r.firstResponseAt.getTime() - r.createdAt.getTime()),
          })
        : ctx.t("my.waiting", { time: formatDuration(ctx.t, now - r.createdAt.getTime()) });
      return `${ctx.t("my.item", {
        number: r.number,
        company: r.companyName,
        status: ctx.t(`status.${r.status}`),
        timer,
      })}\n${complaintUrl(r.number)}`;
    });
    await ctx.reply([ctx.t("my.title"), "", items.join("\n\n")].join("\n"), {
      link_preview_options: { is_disabled: true },
      // Mini App: те же жалобы с ответами банков, вход по initData без пароля.
      // Telegram принимает web_app только по https — локально (http) кнопку не показываем.
      reply_markup: appUrl().startsWith("https://")
        ? new InlineKeyboard().webApp(ctx.t("btn.openApp"), `${appUrl()}/tma`)
        : undefined,
    });
  }
  await offerOverdueAppeals(ctx, true);
}

/** /app — Mini App кнопкой (https) или ссылка на сайт (локально). */
export async function showApp(ctx: BotContext): Promise<void> {
  const url = miniAppUrl(appUrl());
  if (!url) {
    await ctx.reply(ctx.t("app.site", { url: appUrl() }));
    return;
  }
  await ctx.reply(ctx.t("app.open"), {
    reply_markup: new InlineKeyboard().webApp(ctx.t("btn.openApp"), url),
  });
  await track({ name: "mini_app_offered", userId: ctx.user?.id, source: "bot", props: { via: "command" } });
}

/** /offer — короткий пересказ оферты и кнопка на полный текст. */
export async function showOffer(ctx: BotContext): Promise<void> {
  await ctx.reply(ctx.t("offer.intro", { version: OFFER_VERSION.split("-").reverse().join(".") }), {
    reply_markup: new InlineKeyboard().url(ctx.t("btn.openOffer"), offerUrl(ctx.lang)),
    link_preview_options: { is_disabled: true },
  });
  await track({ name: "offer_opened", userId: ctx.user?.id, source: "bot", props: { via: "command" } });
}
