import "server-only";
import { botLog } from "../errors";
import { setChatCommands } from "../commands";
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

/**
 * Язык уже выбран? Вручную в боте (кнопка, /lang) или у человека есть аккаунт —
 * тогда язык берётся из профиля. Иначе первый экран бота — выбор языка.
 */
export function langChosen(ctx: BotContext): boolean {
  return ctx.session.langManual === true || Boolean(ctx.user);
}

/** Первое знакомство: язык уже выбран кнопкой, сразу просим номер. */
async function welcome(ctx: BotContext): Promise<void> {
  await ctx.reply(ctx.t("welcome"));
  await askContact(ctx);
}

/** Что делает /start с этим payload. Вызывается и повторно — после выбора языка. */
export async function runStart(ctx: BotContext, payload: string): Promise<void> {
  // Привязка чата сотрудника компании к алертам (ссылка из настроек кабинета).
  if (payload.startsWith(BIND_PREFIX)) return handleBindStart(ctx, payload);
  // Кабинет компании: приглашение и вход сотрудника — тоже мимо OIDC.
  if (payload.startsWith(CABINET_JOIN_PREFIX)) return handleCabinetJoin(ctx, payload);
  if (payload === CABINET_START_PAYLOAD) return sendCabinetLink(ctx);
  // Ссылка входа на сайт: t.me/<bot>?start=login из встроенного браузера Telegram.
  if (payload === LOGIN_START_PAYLOAD) return sendLoginLink(ctx);
  // «У меня тоже» со страницы сигнала — отмечаем и продолжаем обычный /start.
  const meToo = payload.startsWith(ME_TOO_START_PREFIX) && (await meTooFromStart(ctx, payload));

  await track({
    name: "bot_started",
    userId: ctx.user?.id,
    anonId: ctx.from ? `tg:${ctx.from.id}` : undefined,
    source: "bot",
    props: { start_payload: payload || null, returning: Boolean(ctx.user) },
  });

  if (ctx.user) {
    if (meToo) return;
    await showMenu(ctx);
    const unfinished = unfinishedDraft(ctx);
    if (unfinished) await offerResume(ctx, unfinished);
    return;
  }
  await welcome(ctx);
}

onboarding.command("start", async (ctx) => {
  // Первый /start — сначала язык («Tilni tanlang / Выберите язык»), потом всё
  // остальное. Payload (приглашение, вход на сайт, «у меня тоже») ждёт в сессии.
  if (!langChosen(ctx)) {
    ctx.session.startPayload = ctx.match;
    await askLanguage(ctx);
    return;
  }
  await runStart(ctx, ctx.match);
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

  if (ctx.user) await setUserLang(ctx.user.id, lang);

  // Выбор языка прервал /start — доигрываем исходное действие на выбранном языке.
  // Шаг «lang» ещё не сменился, значит человек ответил на тот самый вопрос, а не
  // вспомнил про /lang посреди отзыва: старый payload в этом случае просто забываем.
  const payload = ctx.session.step === "lang" ? ctx.session.startPayload : undefined;
  ctx.session.startPayload = undefined;
  if (payload !== undefined) {
    await runStart(ctx, payload);
    return;
  }

  if (ctx.user) {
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
