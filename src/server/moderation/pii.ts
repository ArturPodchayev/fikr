/**
 * Автомаска персональных данных в публичном тексте жалобы.
 * Чистые функции без зависимостей: вызываются и сайтом, и ботом до сохранения.
 *
 * Маскируем:
 *  - номера карт (Uzcard 8600, Humo 9860, Visa, Mastercard; 16 цифр, допускаются пробелы и дефисы);
 *  - ПИНФЛ / JSHSHIR (14 цифр);
 *  - телефоны Узбекистана (+998 XX XXX XX XX и 9-значные локальные);
 *  - серии и номера паспортов / ID-карт (AA1234567, латиница и кириллица).
 * Сумм и дат не трогаем: «1 500 000 so'm» не похоже ни на один шаблон.
 */

export type PiiKind = "card" | "pinfl" | "phone" | "passport";

export interface MaskResult {
  text: string;
  found: Record<PiiKind, number>;
}

const D = "\\d";
const SEP = "[ \\-]?";

// 16 цифр группами по 4 (или слитно). Слева и справа не должно быть цифр.
const CARD = new RegExp(
  `(?<![\\d])(${D}{4})${SEP}(${D}{4})${SEP}(${D}{4})${SEP}(${D}{4})(?![\\d])`,
  "g",
);

const PINFL = /(?<!\d)[1-6]\d{13}(?!\d)/g;

// +998 90 123 45 67 / 998901234567 / (90) 123-45-67 / 90 123 45 67 / 901234567
const OPERATOR_CODES = "(?:20|33|50|55|61|62|65|66|67|69|70|71|72|73|74|75|76|77|78|79|88|90|91|93|94|95|97|98|99)";
const PHONE = new RegExp(
  `(?<![\\d+])(?:\\+?998${SEP})?\\(?${OPERATOR_CODES}\\)?${SEP}\\d{3}${SEP}\\d{2}${SEP}\\d{2}(?!\\d)`,
  "g",
);

// Две буквы (латиница или кириллица) + 7 цифр: AA1234567, АВ 1234567.
const PASSPORT = /(?<![\p{L}\d])([A-ZА-ЯЎҚҒҲ]{2})\s?(\d{7})(?!\d)/gu;

function lastDigits(value: string, n: number): string {
  return value.replace(/\D/g, "").slice(-n);
}

export function maskPii(input: string): MaskResult {
  const found: Record<PiiKind, number> = {
    card: 0,
    pinfl: 0,
    phone: 0,
    passport: 0,
  };

  // Порядок важен: длинные цифровые шаблоны раньше коротких.
  let text = input.replace(CARD, (m) => {
    found.card++;
    return `**** **** **** ${lastDigits(m, 4)}`;
  });

  text = text.replace(PINFL, () => {
    found.pinfl++;
    return "**************";
  });

  text = text.replace(PHONE, (m) => {
    found.phone++;
    return `+998 ** *** ** ${lastDigits(m, 2)}`;
  });

  text = text.replace(PASSPORT, (_m, series: string) => {
    found.passport++;
    return `${series}*******`;
  });

  return { text, found };
}

export function hasPii(result: MaskResult): boolean {
  return Object.values(result.found).some((n) => n > 0);
}
