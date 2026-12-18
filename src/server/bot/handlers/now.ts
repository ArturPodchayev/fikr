import "server-only";
import { InlineKeyboard } from "grammy";
import { track } from "@/server/analytics";
import { addMeToo, listActiveIncidents } from "@/server/incidents";
import { encodeCallback } from "../callbacks";
import type { BotContext } from "../context";
import { writeComplaintKeyboard } from "../keyboards";

/** «Что сломалось сейчас» — открытые всплески с кнопкой «У меня тоже». */
export async function showNow(ctx: BotContext): Promise<void> {
  const incidents = await listActiveIncidents();
  await track({
    name: "now_opened",
    userId: ctx.user?.id,
    anonId: ctx.from ? `tg:${ctx.from.id}` : undefined,
    source: "bot",
    props: { incidents: incidents.length },
  });

  if (!incidents.length) {
    await ctx.reply(ctx.t("now.empty"), { reply_markup: writeComplaintKeyboard(ctx.t) });
    return;
  }

  const lines = incidents.map((i) =>
    ctx.t("now.item", { company: i.companyName, count: i.complaintsLastHour + i.meToo }),
  );
  const keyboard = new InlineKeyboard();
  for (const i of incidents) {
    keyboard.text(ctx.t("btn.meToo", { company: i.companyName }), encodeCallback({ kind: "meToo", incidentId: i.id })).row();
  }
  keyboard.text(ctx.t("btn.writeComplaint"), encodeCallback({ kind: "newComplaint" }));

  await ctx.reply([ctx.t("now.title"), "", ...lines].join("\n"), { reply_markup: keyboard });
}

/** «У меня тоже» доступно без верификации — минимальное трение; один голос на Telegram-аккаунт. */
export async function onMeToo(ctx: BotContext, incidentId: string): Promise<void> {
  const voterKey = ctx.user ? `user:${ctx.user.id}` : `tg:${ctx.from!.id}`;
  const result = await addMeToo({ incidentId, voterKey, userId: ctx.user?.id, source: "bot" });
  if (!result) {
    await ctx.answerCallbackQuery();
    return;
  }
  await ctx.answerCallbackQuery({
    text: result.added ? ctx.t("now.meTooThanks", { count: result.total }) : ctx.t("now.meTooAlready"),
  });
  if (result.added) {
    await ctx.reply(ctx.t("now.offerComplaint"), { reply_markup: writeComplaintKeyboard(ctx.t) });
  }
}

export const ME_TOO_START_PREFIX = "me2_";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** «У меня тоже» со страницы сигнала на сайте: t.me/<bot>?start=me2_<incidentId>. */
export async function meTooFromStart(ctx: BotContext, payload: string): Promise<boolean> {
  const incidentId = payload.slice(ME_TOO_START_PREFIX.length);
  if (!UUID.test(incidentId) || !ctx.from) return false;
  const voterKey = ctx.user ? `user:${ctx.user.id}` : `tg:${ctx.from.id}`;
  const result = await addMeToo({ incidentId, voterKey, userId: ctx.user?.id, source: "web" });
  if (!result) return false;
  await ctx.reply(result.added ? ctx.t("now.meTooThanks", { count: result.total }) : ctx.t("now.meTooAlready"));
  return true;
}
