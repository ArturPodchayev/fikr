/**
 * Адрес возврата после входа. Пускаем только путь этого же сайта: «//evil.com»,
 * «https://…» и «/\evil.com» браузер считает другим origin, поэтому отбрасываем.
 * Путь приходит уже с префиксом локали (/ru/media), поэтому его не трогаем.
 */
const MAX = 512;

export function safeNextPath(raw: string | string[] | null | undefined, fallback: string): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value || value.length > MAX) return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  // Управляющие символы и перевод строки в Location — путь к подделке заголовков.
  if (/[\u0000-\u001f\u007f]/.test(value)) return fallback;
  return value;
}
