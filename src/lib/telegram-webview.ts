/**
 * Встроенный браузер Telegram. В нём «Войти через Telegram» (OIDC) мёртв:
 * oauth.telegram.org не может переключиться в само приложение, на iPhone
 * «Continue with Telegram» и «log in with phone number» просто ничего не делают.
 * Поэтому в этом браузере OIDC-кнопку не показываем вовсе.
 */
export function isTelegramInApp(opts: {
  userAgent?: string | null;
  hasWebviewProxy?: boolean;
  search?: string | null;
}): boolean {
  if (opts.hasWebviewProxy) return true;
  const ua = opts.userAgent ?? "";
  if (/Telegram/i.test(ua)) return true;
  const search = opts.search ?? "";
  return /[?&]tgWebApp(Data|Platform|Version)=/.test(search);
}

/** Признаки, видимые только в браузере: вызывается из клиентского компонента. */
export function detectTelegramInApp(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as unknown as { TelegramWebviewProxy?: unknown; Telegram?: { WebApp?: unknown } };
  return isTelegramInApp({
    userAgent: window.navigator.userAgent,
    hasWebviewProxy: Boolean(w.TelegramWebviewProxy ?? w.Telegram?.WebApp),
    search: window.location.search,
  });
}
