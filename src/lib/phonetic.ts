/**
 * Звуковой ключ названий компаний. Один нормализатор на всё: бот и голос
 * (`src/server/stt/transcript.ts`) и подсказки в форме отзыва на сайте.
 *
 * Чистые функции без зависимостей — модуль безопасно импортировать в клиент.
 */

const CYRILLIC_TO_LATIN: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", ғ: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z",
  и: "i", й: "y", к: "k", қ: "k", л: "l", м: "m", н: "n", о: "o", ў: "u", п: "p",
  р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ҳ: "h", ц: "ts", ч: "ch", ш: "sh",
  щ: "sh", ъ: "", ы: "i", ь: "", э: "e", ю: "yu", я: "ya",
};

/**
 * Кириллица и латиница сводятся к одному алфавиту, похожие буквы склеиваются
 * (x/h, q/k, c/k, w/v), двойные схлопываются.
 * «Хамкор», «Hamkor», «Xamkor» → один и тот же ключ.
 */
export function phoneticKey(text: string): string {
  let out = text.toLowerCase().replace(/[ʻʼ’‘`´']/g, "");
  out = [...out].map((ch) => CYRILLIC_TO_LATIN[ch] ?? ch).join("");
  out = out
    .replace(/x/g, "h")
    .replace(/q/g, "k")
    .replace(/c/g, "k")
    .replace(/w/g, "v")
    .replace(/ts/g, "s")
    .replace(/[^a-z0-9]/g, "")
    .replace(/(.)\1+/g, "$1");
  return out;
}

export function levenshtein(a: string, b: string, max = 3): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(row[j - 1]! + 1, prev[j]! + 1, prev[j - 1]! + cost);
      best = Math.min(best, row[j]!);
    }
    if (best > max) return max + 1;
    prev = row;
  }
  return prev[b.length]!;
}

/**
 * Допустимое расхождение: короткие (СКБ, НБУ, ТБС) — только точно,
 * 5–6 букв — одна ошибка, от 7 букв — две. Иначе «деньги» становятся
 * «Tenge Bank», а «капитан» — «Kapitalbank».
 */
export function allowedDistance(key: string): number {
  if (key.length < 5) return 0;
  return key.length < 7 ? 1 : 2;
}
