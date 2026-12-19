import "server-only";
import { botLog } from "../errors";
import { setChatCommands } from "../commands";
import { Composer, InlineKeyboard } from "grammy";
import { track } from "@/server/analytics";
import {
  IdentityError,
  registerVerifiedTelegramUser,
  setUserLang,
  telegramPhoneProvider,
} from "@/server/identity";
import type { BotContext } from "../context";
import { botT, type BotLang } from "../i18n";
import { encodeCallback } from "../callbacks";
import { contactKeyboard, languageKeyboard, mainMenu } from "../keyboards";
import { askContact } from "./contact";
import { resumePending } from "./pending";
import { ME_TOO_START_PREFIX, meTooFromStart } from "./now";
import { BIND_PREFIX, handleBindStart } from "./bind";
import { LOGIN_START_PAYLOAD, sendLoginLink } from "./login";
import {
  CABINET_JOIN_PREFIX,
  CABINET_START_PAYLOAD,
  handleCabinetJoin,
  sendCabinetLink,
} from "./cabinet";
import { askProblem, offerResume, unfinishedDraft } from "./intake";

export const onboarding = new Composer<BotContext>();

/** Показывает главное меню подтверждённому пользователю; остальным — кнопку контакта. */
export async function showMenu(ctx: BotContext): Promise<void> {
  if (!ctx.user?.verifiedAt) return askContact(ctx, Boolean(ctx.session.pending));
  ctx.session.step = "idle";
  await ctx.reply(`${ctx.t("menuHint")}\n\n${ctx.t("help")}`, {
    reply_markup: mainMenu(ctx.t),
  });
}

export async function askLanguage(ctx: BotContext): Promise<void> {
  ctx.session.step = ctx.user ? ctx.session.step : "lang";
  await ctx.reply(ctx.t("chooseLanguage"), { reply_markup: languageKeyboard() });
}

export { askContact };

/** Первое знакомство: язык угадан по Telegram, сразу просим номер; сменить язык — одной кнопкой. */
async function welcome(ctx: BotContext): Promise<void> {
  const other = ctx.lang === "ru" ? "uz" : "ru";
  await ctx.reply(ctx.t("welcome"), {
    reply_markup: new InlineKeyboard().text(
      other === "uz" ? "🇺🇿 O'zbekcha" : "🇷🇺 Русский",
      encodeCallback({ kind: "lang", lang: other }),
    ),
  });
  await askContact(ctx);
}

onboarding.command("start", async (ctx) => {
  // Привязка чата сотрудника компании к алертам (ссылка из настроек кабинета).
  if (ctx.match.startsWith(BIND_PREFIX)) return handleBindStart(ctx, ctx.match);
  // Кабинет компании: приглашение и вход сотрудника — тоже мимо OIDC.
  if (ctx.match.startsWith(CABINET_JOIN_PREFIX)) return handleCabinetJoin(ctx, ctx.match);
  if (ctx.match === CABINET_START_PAYLOAD) return sendCabinetLink(ctx);
  // Ссылка входа на сайт: t.me/<bot>?start=login из встроенного браузера Telegram.
  if (ctx.match === LOGIN_START_PAYLOAD) return sendLoginLink(ctx);
  // «У меня тоже» со страницы сигнала — отмечаем и продолжаем обычный /start.
  const meToo = ctx.match.startsWith(ME_TOO_START_PREFIX) && (await meTooFromStart(ctx, ctx.match));

  await track({
    name: "bot_started",
    userId: ctx.user?.id,
    anonId: ctx.from ? `tg:${ctx.from.id}` : undefined,
    source: "bot",
    props: { start_payload: ctx.match || null, returning: Boolean(ctx.user) },
  });

  if (ctx.user) {
    if (meToo) return;
    await showMenu(ctx);
    const unfinished = unfinishedDraft(ctx);
    if (unfinished) await offerResume(ctx, unfinished);
    return;
  }
  await welcome(ctx);
});

onboarding.command("lang", askLanguage);

/** Выбор языка: в онбординге ведёт к контакту, у подтверждённого — просто меняет язык. */
export async function onLanguageChosen(ctx: BotContext, lang: BotLang): Promise<void> {
  ctx.session.lang = lang;
  ctx.session.langManual = true;
  ctx.lang = lang;
  ctx.t = botT(lang);
  await ctx.answerCallbackQuery();
  await ctx.editMessageReplyMarkup().catch(() => undefined);
  if (ctx.chat) {
    void setChatCommands(ctx.api, ctx.chat.id, lang).catch((error) =>
      botLog(ctx, "setMyCommands failed", error),
    );
  }

  if (ctx.user) {
    await setUserLang(ctx.user.id, lang);
    await ctx.reply(ctx.t("languageSet"), { reply_markup: mainMenu(ctx.t) });
    return;
  }
  await ctx.reply(ctx.t("languageSet"));
  await askContact(ctx, Boolean(ctx.session.pending));
}

/** Контакт кнопкой: засчитываем только свой (contact.user_id === from.id) и пишем в БД. */
export async function handleContact(
  ctx: BotContext,
  contact: { user_id?: number; phone_number: string },
): Promise<void> {
  try {
    const identity = await telegramPhoneProvider.verify({ fromId: ctx.from!.id, contact });
    const { user, isNew } = await registerVerifiedTelegramUser(
      {
        telegramId: ctx.from!.id,
        username: ctx.from!.username,
        firstName: ctx.from!.first_name,
        lastName: ctx.from!.last_name,
        lang: ctx.lang,
      },
      identity,
    );
    ctx.user = user;

    await track({
      name: isNew ? "signup" : "user_reverified",
      userId: user.id,
      anonId: `tg:${ctx.from!.id}`,
      source: "bot",
      props: { method: identity.provider, lang: ctx.lang },
    });

    await ctx.reply(ctx.t("verified", { name: ctx.from!.first_name }), {
      reply_markup: mainMenu(ctx.t),
    });
    // Жалоба, присланная до подтверждения, продолжается сама — без повторного ввода.
    if (!(await resumePending(ctx))) await askProblem(ctx);
  } catch (error) {
    if (error instanceof IdentityError) {
      await ctx.reply(ctx.t("contactNotOwn"), { reply_markup: contactKeyboard(ctx.t) });
      return;
    }
    throw error;
  }
}

onboarding.on("message:contact", (ctx) => handleContact(ctx, ctx.message.contact));
