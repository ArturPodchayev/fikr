import type { BotLang } from "./i18n";

const UZ_CYRILLIC = /[ўқғҳ]/iu;
const UZ_CYRILLIC_WORDS = /(?<!\p{L})(ва|учун|билан|эмас|керак|бўлди|йўқ|менинг|пулим|картам)(?!\p{L})/iu;
const RU_IN_LATIN = /(?<!\p{L})(ya|menya|mne|pochemu|deneg|karty|bank ne|spisali|ne mogu|uzhe)(?!\p{L})/iu;

/**
 * Язык текста жалобы: кириллица → ru (или uz, если есть ў/қ/ғ/ҳ и узбекские слова),
 * латиница → uz (русский транслитом встречается редко — отдельные маркеры).
 * null — текст слишком короткий или смешанный, не угадываем.
 */
export function detectTextLang(text: string): BotLang | null {
  const cyr = (text.match(/\p{Script=Cyrillic}/gu) ?? []).length;
  const lat = (text.match(/[a-z]/giu) ?? []).length;
  if (cyr + lat < 10) return null;
  if (cyr >= lat * 2) {
    return UZ_CYRILLIC.test(text) || UZ_CYRILLIC_WORDS.test(text) ? "uz" : "ru";
  }
  if (lat >= cyr * 2) {
    const ruHits = text.match(new RegExp(RU_IN_LATIN, "giu"))?.length ?? 0;
    return ruHits >= 2 ? "ru" : "uz";
  }
  return null;
}
