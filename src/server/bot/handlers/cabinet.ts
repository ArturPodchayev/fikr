import "server-only";
import { InlineKeyboard } from "grammy";
import { track } from "@/server/analytics";
import { appUrl } from "@/lib/urls";
import { memberById, memberByTelegram, type CabinetMember } from "@/server/cabinet/auth";
import { acceptWithTelegram } from "@/server/cabinet/invites";
import { botLoginUrl, issueLoginToken, LINK_TTL_MINUTES } from "@/server/cabinet/login-links";
import { CABINET_JOIN_PREFIX, CABINET_START_PAYLOAD } from "@/lib/bot-links";
import type { BotContext } from "../context";

/**
 * Вход сотрудника компании в кабинет через бота. Нужен из-за встроенного
 * браузера Telegram: там «Войти через Telegram» (OIDC) мёртв, а бот знает
 * Telegram-id сам — Telegram его и подтверждает. Поэтому бот принимает
 * приглашение и выдаёт одноразовую ссылку-вход, которая ставит ту же cookie.
 *
 *   /start cab_<token> — первый вход по приглашению
 *   /start cabinet     — вход того, кого уже пригласили
 */

export { CABINET_JOIN_PREFIX, CABINET_START_PAYLOAD };

/** Кнопка со ссылкой-входом. false — приложение живёт не на https, ссылку не выписываем. */
async function sendLink(ctx: BotContext, member: CabinetMember, first: boolean): Promise<boolean> {
  if (!appUrl().startsWith("https://")) {
    await ctx.reply(ctx.t("cabinet.unavailable"));
    return false;
  }
  const token = await issueLoginToken(member.id);
  await ctx.reply(
    ctx.t(first ? "cabinet.joined" : "cabinet.lead", {
      company: member.companyName,
      minutes: LINK_TTL_MINUTES,
    }),
    { reply_markup: new InlineKeyboard().url(ctx.t("btn.openCabinet"), botLoginUrl(token, ctx.lang)) },
  );
  await track({
    name: "cabinet_login_link_sent",
    anonId: `member:${member.id}`,
    source: "bot",
    props: { company_id: member.companyId, via: "bot" },
  });
  return true;
}

/** `/start cab_<token>`: принимаем приглашение этим Telegram и сразу пускаем в кабинет. */
export async function handleCabinetJoin(ctx: BotContext, payload: string): Promise<void> {
  const token = payload.slice(CABINET_JOIN_PREFIX.length);
  if (!ctx.from) return;
  const result = await acceptWithTelegram(token, {
    telegramUserId: ctx.from.id,
    name: [ctx.from.first_name, ctx.from.last_name].filter(Boolean).join(" ") || null,
  });

  if (!result.ok) {
    // Этот Telegram уже заведён в кабинете: приглашение не тратим, просто пускаем.
    const existing = result.error === "telegramTaken" ? await memberByTelegram(ctx.from.id) : null;
    if (existing) {
      await sendLink(ctx, existing, false);
      return;
    }
    await ctx.reply(ctx.t("cabinet.inviteInvalid"));
    return;
  }

  const member = await memberById(result.memberId);
  if (!member) {
    await ctx.reply(ctx.t("cabinet.inviteInvalid"));
    return;
  }
  await sendLink(ctx, member, true);
}

/** `/start cabinet`: вход сотрудника, которого уже пригласили. */
export async function sendCabinetLink(ctx: BotContext): Promise<void> {
  if (!ctx.from) return;
  const member = await memberByTelegram(ctx.from.id);
  if (!member) {
    await ctx.reply(ctx.t("cabinet.notMember"));
    return;
  }
  await sendLink(ctx, member, false);
}
