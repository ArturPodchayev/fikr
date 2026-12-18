import "server-only";
import { Composer } from "grammy";
import { track } from "@/server/analytics";
import {
  IdentityError,
  registerVerifiedTelegramUser,
  setUserLang,
  telegramPhoneProvider,
} from "@/server/identity";
import type { BotContext } from "../context";
import { botT, type BotLang } from "../i18n";
import { contactKeyboard, languageKeyboard, mainMenu } from "../keyboards";
import { BIND_PREFIX, handleBindStart } from "./bind";
import { askProblem } from "./intake";

export const onboarding = new Composer<BotContext>();

/** Показывает главное меню подтверждённому пользователю. */
export async function showMenu(ctx: BotContext): Promise<void> {
  ctx.session.step = "idle";
  await ctx.reply(`${ctx.t("menuHint")}\n\n${ctx.t("help")}`, {
    reply_markup: mainMenu(ctx.t),
  });
}

export async function askLanguage(ctx: BotContext): Promise<void> {
  ctx.session.step = ctx.user ? ctx.session.step : "lang";
  await ctx.reply(ctx.t("chooseLanguage"), { reply_markup: languageKeyboard() });
}

export async function askContact(ctx: BotContext): Promise<void> {
  ctx.session.step = "contact";
  await ctx.reply(`${ctx.t("askContact")}\n\n${ctx.t("oneidSoon")}`, {
    reply_markup: contactKeyboard(ctx.t),
  });
}

onboarding.command("start", async (ctx) => {
  // Привязка чата сотрудника компании к алертам (ссылка из настроек кабинета).
  if (ctx.match.startsWith(BIND_PREFIX)) return handleBindStart(ctx, ctx.match);

  await track({
    name: "bot_started",
    userId: ctx.user?.id,
    anonId: ctx.from ? `tg:${ctx.from.id}` : undefined,
    source: "bot",
    props: { start_payload: ctx.match || null, returning: Boolean(ctx.user) },
  });

  if (ctx.user) {
    await showMenu(ctx);
    return;
  }
  await askLanguage(ctx);
});

onboarding.command("lang", askLanguage);

/** Выбор языка: в онбординге ведёт к контакту, у подтверждённого — просто меняет язык. */
export async function onLanguageChosen(ctx: BotContext, lang: BotLang): Promise<void> {
  ctx.session.lang = lang;
  ctx.lang = lang;
  ctx.t = botT(lang);
  await ctx.answerCallbackQuery();
  await ctx.editMessageReplyMarkup().catch(() => undefined);

  if (ctx.user) {
    await setUserLang(ctx.user.id, lang);
    await ctx.reply(ctx.t("languageSet"), { reply_markup: mainMenu(ctx.t) });
    return;
  }
  await ctx.reply(ctx.t("languageSet"));
  await askContact(ctx);
}

onboarding.on("message:contact", async (ctx) => {
  const contact = ctx.message.contact;
  try {
    const identity = await telegramPhoneProvider.verify({ fromId: ctx.from.id, contact });
    const { user, isNew } = await registerVerifiedTelegramUser(
      {
        telegramId: ctx.from.id,
        username: ctx.from.username,
        firstName: ctx.from.first_name,
        lastName: ctx.from.last_name,
        lang: ctx.lang,
      },
      identity,
    );
    ctx.user = user;

    await track({
      name: isNew ? "signup" : "user_reverified",
      userId: user.id,
      anonId: `tg:${ctx.from.id}`,
      source: "bot",
      props: { method: identity.provider, lang: ctx.lang },
    });

    await ctx.reply(ctx.t("verified", { name: ctx.from.first_name }), {
      reply_markup: mainMenu(ctx.t),
    });
    await askProblem(ctx);
  } catch (error) {
    if (error instanceof IdentityError) {
      await ctx.reply(ctx.t("contactNotOwn"), { reply_markup: contactKeyboard(ctx.t) });
      return;
    }
    throw error;
  }
});
