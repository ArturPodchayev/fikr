import "server-only";
import { Bot } from "grammy";
import { requireEnv } from "@/env";
import { track } from "@/server/analytics";

/**
 * Telegram-бот fikr.uz. Работает через webhook (POST /api/telegram),
 * экземпляр создаётся лениво — без токена сборка и сайт продолжают работать.
 */

const GREETING = [
  "Assalomu alaykum! 👋 Bu — fikr.uz.",
  "Bank, to'lov tizimi yoki operator bilan muammo bo'ldimi? Yozing yoki ovozli xabar yuboring — shikoyatingizni ochiq e'lon qilamiz va kompaniya javob berishini kuzatamiz.",
  "",
  "Здравствуйте! Это fikr.uz — независимая площадка жалоб на компании Узбекистана. Опишите проблему текстом или голосом.",
].join("\n");

const COMING_SOON =
  "Rahmat! Shikoyatlarni qabul qilish tez orada ishga tushadi. / Спасибо! Приём жалоб скоро заработает.";

function telegramAnonId(id: number): string {
  return `tg:${id}`;
}

function createBot(): Bot {
  const bot = new Bot(requireEnv("TELEGRAM_BOT_TOKEN"));

  bot.command("start", async (ctx) => {
    await ctx.reply(GREETING);
    if (ctx.from) {
      await track({
        name: "bot_started",
        anonId: telegramAnonId(ctx.from.id),
        source: "bot",
        props: { start_payload: ctx.match || null, lang: ctx.from.language_code },
      });
    }
  });

  bot.on(["message:text", "message:voice"], async (ctx) => {
    await ctx.reply(COMING_SOON);
    await track({
      name: "bot_message_received",
      anonId: telegramAnonId(ctx.from.id),
      source: "bot",
      props: { kind: ctx.message.voice ? "voice" : "text" },
    });
  });

  bot.catch((err) => {
    console.error("[bot] update failed", err.error);
  });

  return bot;
}

let bot: Bot | undefined;

export function getBot(): Bot {
  bot ??= createBot();
  return bot;
}
