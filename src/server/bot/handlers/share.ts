import "server-only";
import { InlineKeyboard } from "grammy";
import { track } from "@/server/analytics";
import { getPublicComplaint } from "@/server/public/complaints";
import { complaintUrl } from "@/lib/urls";
import type { BotContext } from "../context";
import { botT, guessLang, type BotT } from "../i18n";

/** Текст, которым делятся: коротко, с номером и ссылкой. */
export function shareText(t: BotT, company: string, number: number): string {
  return t("share.text", { company, number });
}

/**
 * Кнопка «Поделиться». Если у бота включён inline-режим (BotFather → /setinline) —
 * switch_inline_query с карточкой жалобы; иначе обычная ссылка t.me/share.
 */
export function shareButton(
  ctx: BotContext,
  kb: InlineKeyboard,
  input: { number: number; company: string },
): InlineKeyboard {
  const label = ctx.t("btn.share");
  if (ctx.me?.supports_inline_queries) return kb.switchInline(label, `c${input.number}`);
  const url = complaintUrl(input.number, ctx.lang);
  const share = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(shareText(ctx.t, input.company, input.number))}`;
  return kb.url(label, share);
}

/** Inline-запрос «c123» → карточка публичной жалобы для пересылки в любой чат. */
export async function onInlineQuery(ctx: BotContext): Promise<void> {
  const query = ctx.inlineQuery?.query.trim() ?? "";
  const number = Number(query.replace(/^c/i, ""));
  const complaint = Number.isSafeInteger(number) && number > 0 ? await getPublicComplaint(number) : null;
  if (!complaint) {
    await ctx.answerInlineQuery([], { cache_time: 10 });
    return;
  }
  const lang = guessLang(ctx.from?.language_code);
  const t = botT(lang);
  const url = complaintUrl(complaint.number, lang);
  await ctx.answerInlineQuery(
    [
      {
        type: "article",
        id: `c${complaint.number}`,
        title: t("share.title", { company: complaint.companyName, number: complaint.number }),
        description: (complaint.title ?? complaint.body).slice(0, 120),
        input_message_content: {
          message_text: `${shareText(t, complaint.companyName, complaint.number)}\n${url}`,
          link_preview_options: { is_disabled: false },
        },
        reply_markup: new InlineKeyboard().url(t("btn.openComplaint"), url),
      },
    ],
    { cache_time: 60 },
  );
  await track({
    name: "complaint_shared",
    anonId: ctx.from ? `tg:${ctx.from.id}` : undefined,
    source: "bot",
    props: { number: complaint.number, via: "inline" },
  });
}
