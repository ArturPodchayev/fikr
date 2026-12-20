import type { TelegramWebApp } from "./tma-bridge";

/** Фон мини-аппа (.tma в globals.css): им же красим шапку и низ WebView. */
const TMA_LIGHT_BG = "#f2f1ec";

/**
 * Встраивается в <head> после THEME_SCRIPT: в Mini App вешает класс `tma`
 * и снимает `dark` до гидрации — мини-апп всегда светлый.
 */
export const TMA_THEME_SCRIPT = `(function(){try{
if(sessionStorage.getItem("fikr:tma")!=="1")return;
var h=document.documentElement;h.classList.add("tma");
h.classList.remove("dark");
}catch(e){}})();`;

/**
 * Материал приложения — светлая палитра сайта (globals.css, блок `.tma`), акцент —
 * орхидея. Шапка и низ WebView красятся в тот же фон, что и страница.
 */
export function applyTmaTheme(tg: TelegramWebApp): void {
  // Мини-апп всегда в светлой газетной теме сайта, в любой теме клиента Telegram.
  const root = document.documentElement;
  root.classList.add("tma");
  root.classList.remove("dark");
  // Старые клиенты бросают на незнакомых ключах цвета — каждую настройку отдельно.
  for (const set of [
    () => tg.setHeaderColor?.(TMA_LIGHT_BG),
    () => tg.setBackgroundColor?.(TMA_LIGHT_BG),
    () => tg.setBottomBarColor?.(TMA_LIGHT_BG),
  ]) {
    try {
      set();
    } catch {
      // Цвет WebView останется системным.
    }
  }
}
