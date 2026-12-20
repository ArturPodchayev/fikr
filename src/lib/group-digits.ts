/**
 * Разряды через тонкий пробел вручную: Intl для uz на сервере (Node) и в браузере
 * группирует по-разному (запятая против пробела) — гидрация бы не совпала.
 * Отдельный модуль без "use client": функцию зовут и серверные страницы.
 */
export function groupDigits(value: number): string {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, "\u2009");
}
