/**
 * CSV для выгрузки медиа-срезa. Чистая функция, без обращений к БД.
 *
 * Разделитель — точка с запятой, числа с запятой в дробной части: так Excel
 * с русской локалью открывает файл без «Мастера импорта». BOM в начале, иначе
 * тот же Excel читает кириллицу как кракозябры.
 */

export const CSV_SEPARATOR = ";";
const BOM = "\ufeff";

export type CsvValue = string | number | null;

/** Экранирование: кавычки удваиваем, поле в кавычках — если есть разделитель, кавычка или перевод строки. */
export function csvCell(value: CsvValue): string {
  if (value === null) return "";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "";
    // Запятая вместо точки: русский Excel иначе считает «4.52» текстом.
    return String(value).replace(".", ",");
  }
  return /[";\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function toCsv(header: string[], body: CsvValue[][]): string {
  return (
    BOM +
    [header, ...body]
      .map((row) => row.map((cell) => csvCell(cell)).join(CSV_SEPARATOR))
      .join("\r\n") +
    "\r\n"
  );
}

/** Имя файла выгрузки: fikrhaq-market-business-year-2026-12-20.csv */
export function csvFileName(parts: (string | null)[]): string {
  return `${["fikrhaq-market", ...parts.filter(Boolean)].join("-")}.csv`;
}
