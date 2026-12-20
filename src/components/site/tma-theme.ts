import type { TelegramWebApp } from "./tma-bridge";

/** Тема Telegram этой вкладки: схема и themeParams, чтобы следующая загрузка не мигала. */
export const TMA_THEME_KEY = "fikr:tma-theme";

const COLOR = /^#[0-9a-f]{6}$/i;
const PARAM = /^[a-z_]+$/;

/**
 * Встраивается в <head> после THEME_SCRIPT: в Mini App вешает класс `tma`,
 * схему Telegram (dark/light) и цвета themeParams из прошлой загрузки —
 * до гидрации, пока скрипт Telegram ещё не загрузился.
 */
export const TMA_THEME_SCRIPT = `(function(){try{
if(sessionStorage.getItem("fikr:tma")!=="1")return;
var h=document.documentElement;h.classList.add("tma");
var s=JSON.parse(sessionStorage.getItem(${JSON.stringify(TMA_THEME_KEY)})||"null");
if(!s)return;
h.classList.toggle("dark",s.scheme==="dark");
var p=s.params||{};
for(var k in p){if(${PARAM}.test(k)&&${COLOR}.test(p[k]))h.style.setProperty("--tg-theme-"+k.replace(/_/g,"-"),p[k]);}
}catch(e){}})();`;

/**
 * Материал приложения — из темы Telegram (globals.css, блок `.tma`), акцент остаётся
 * орхидеей. Шапка и низ WebView красятся в тот же фон, что и страница.
 */
export function applyTmaTheme(tg: TelegramWebApp): void {
  const dark = tg.colorScheme === "dark";
  const root = document.documentElement;
  root.classList.add("tma");
  root.classList.toggle("dark", dark);
  const params: Record<string, string> = {};
  for (const [key, value] of Object.entries(tg.themeParams ?? {})) {
    if (PARAM.test(key) && typeof value === "string" && COLOR.test(value)) params[key] = value;
  }
  try {
    sessionStorage.setItem(TMA_THEME_KEY, JSON.stringify({ scheme: dark ? "dark" : "light", params }));
  } catch {
    // Приватный режим: тема применится после загрузки скрипта.
  }
  // Старые клиенты бросают на незнакомых ключах цвета — каждую настройку отдельно.
  for (const set of [
    () => tg.setHeaderColor?.("secondary_bg_color"),
    () => tg.setBackgroundColor?.("secondary_bg_color"),
    () => tg.setBottomBarColor?.("secondary_bg_color"),
  ]) {
    try {
      set();
    } catch {
      // Цвет WebView останется системным.
    }
  }
}
