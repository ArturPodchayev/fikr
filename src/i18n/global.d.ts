import type messages from "../../messages/uz.json";
import type { routing } from "./routing";

// Типизация ключей переводов и локалей: опечатка в t("...") — ошибка компиляции.
declare module "next-intl" {
  interface AppConfig {
    Locale: (typeof routing.locales)[number];
    Messages: typeof messages;
  }
}
