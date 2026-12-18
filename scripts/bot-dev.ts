/**
 * Локальный запуск бота в режиме long polling — тот же код и та же БД, что у webhook.
 *   npm run bot:dev
 * Внимание: снимает webhook. После проверки верните его: npm run bot:webhook -- <url>.
 */
import { config } from "dotenv";

config({ path: ".env.local" });

async function main() {
  const { getBot } = await import("../src/server/bot/index");
  const bot = getBot();

  await bot.api.deleteWebhook();
  const { ALLOWED_UPDATES, setupCommands } = await import("../src/server/bot/commands");
  await setupCommands(bot.api, process.env.NEXT_PUBLIC_APP_URL);
  const me = await bot.api.getMe();
  console.log(`@${me.username} — long polling. Ctrl+C для остановки.`);
  console.log("Webhook снят; после проверки: npm run bot:webhook -- https://<deploy>.vercel.app");

  // Отложенные обращения в ЦБ: на webhook их запускают апдейты, здесь — таймер.
  const { maybeDeliverScheduledAppeals } = await import("../src/server/complaints/scheduled-appeal");
  const sweep = setInterval(() => void maybeDeliverScheduledAppeals(), 60_000);
  const stop = () => {
    clearInterval(sweep);
    void bot.stop();
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);

  await bot.start({
    allowed_updates: [...ALLOWED_UPDATES],
    drop_pending_updates: false,
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
