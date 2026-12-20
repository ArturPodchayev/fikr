/**
 * Тема: светлая, тёмная или как в системе. Выбор лежит в localStorage
 * и в cookie, применяется скриптом в <head> до гидрации — поэтому при загрузке
 * нет вспышки чужой темы. Тёмную тему включает класс `dark` на <html>
 * (токены — в globals.css); светлая стоит в :root и отдельного класса не требует.
 */

export const THEME_KEY = "fikr_theme";
export const THEMES = ["light", "dark", "system"] as const;
export type Theme = (typeof THEMES)[number];

export function isTheme(value: unknown): value is Theme {
  return typeof value === "string" && (THEMES as readonly string[]).includes(value);
}

/**
 * Встраивается в <head> как есть: читает выбор и до первой отрисовки вешает на
 * <html> класс dark. Ошибки глушим — в приватном режиме localStorage кидает.
 */
export const THEME_SCRIPT = `(function(){try{
var k=${JSON.stringify(THEME_KEY)};
var c=document.cookie.match(new RegExp('(?:^|; )'+k+'=(light|dark|system)'));
var v=localStorage.getItem(k)||(c&&c[1])||'system';
var d=v==='dark'||(v==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);
document.documentElement.classList.toggle('dark',d);
document.documentElement.classList.toggle('theme-light',v==='light');
}catch(e){}})();`;

/** Запоминает выбор: localStorage для этого браузера, cookie — чтобы его увидел скрипт в <head>. */
export function rememberTheme(theme: Theme): void {
  try {
    window.localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Приватный режим: хватит cookie.
  }
  // Год и SameSite=Lax: cookie читает тот же скрипт в <head>.
  document.cookie = `${THEME_KEY}=${theme}; path=/; max-age=31536000; samesite=lax`;
}

/** Выбранная тема этого браузера; по умолчанию — как в системе. */
export function storedTheme(): Theme {
  try {
    const value = window.localStorage.getItem(THEME_KEY);
    if (isTheme(value)) return value;
  } catch {
    // localStorage недоступен — остаётся cookie.
  }
  const cookie = document.cookie.match(new RegExp(`(?:^|; )${THEME_KEY}=(light|dark|system)`));
  return isTheme(cookie?.[1]) ? (cookie[1] as Theme) : "system";
}

/** Вешает на <html> класс `dark` по выбору и системной настройке. */
export function applyTheme(theme: Theme): void {
  const dark =
    theme === "dark" ||
    (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
  // Кабинет тёмный, пока светлую не выбрали явно (см. globals.css).
  document.documentElement.classList.toggle("theme-light", theme === "light");
}
