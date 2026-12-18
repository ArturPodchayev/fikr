import "server-only";
import { InlineKeyboard } from "grammy";
import { regulatorFor } from "@/server/ai/appeal";
import { track } from "@/server/analytics";
import { daysSince } from "@/server/complaints/overdue";
import { listUserComplaints, takeOverdueForAppeal } from "@/server/complaints/queries";
import { appUrl, complaintUrl } from "@/lib/urls";
import { encodeCallback } from "../callbacks";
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
