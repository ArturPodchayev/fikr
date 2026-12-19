/**
 * Чистая часть голосового ввода в браузере: выбор формата записи, лимиты
 * и дописывание распознанного текста. Всё, что можно проверить тестами,
 * вынесено сюда; компонент остаётся тонким.
 */

/** Максимум записи — как у Kotib AI: 5 минут и 25 МБ. */
export const RECORD_MAX_SECONDS = 5 * 60;
export const RECORD_MAX_BYTES = 25 * 1024 * 1024;

/**
 * Форматы в порядке предпочтения. Сначала mp4/aac: его принимает и Kotib,
 * и Safari на iPhone (там другого всё равно нет). Дальше ogg/opus, и только
 * потом webm/opus — единственный вариант в Chrome на десктопе.
 */
export const RECORD_MIME_TYPES = [
  "audio/mp4",
  "audio/mp4;codecs=mp4a.40.2",
  "audio/ogg;codecs=opus",
  "audio/webm;codecs=opus",
  "audio/webm",
] as const;

/** null — браузер не умеет ни один формат: кнопку записи прячем. */
export function pickAudioMime(isTypeSupported?: (type: string) => boolean): string | null {
  if (!isTypeSupported) return null;
  return RECORD_MIME_TYPES.find((type) => isTypeSupported(type)) ?? null;
}

/** Расширение файла для multipart: Kotib смотрит и на имя. */
export function fileNameFor(mimeType: string): string {
  if (mimeType.includes("mp4")) return "voice.m4a";
  if (mimeType.includes("ogg")) return "voice.ogg";
  return "voice.webm";
}

/** Распознанное дописываем к набранному, не затирая его. */
export function appendTranscript(current: string, recognized: string): string {
  const text = recognized.trim();
  if (!text) return current;
  const base = current.replace(/\s+$/, "");
  if (!base) return text;
  // Новая мысль с новой строки, если предыдущая закончена знаком.
  return /[.!?…]$/.test(base) ? `${base}\n${text}` : `${base} ${text}`;
}

export function formatElapsed(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** Запись доступна только в браузере с MediaRecorder, getUserMedia и поддерживаемым форматом. */
export function recordingSupported(win: {
  MediaRecorder?: { isTypeSupported?: (t: string) => boolean };
  navigator?: { mediaDevices?: { getUserMedia?: unknown } };
}): boolean {
  if (!win.MediaRecorder || typeof win.navigator?.mediaDevices?.getUserMedia !== "function") return false;
  return pickAudioMime(win.MediaRecorder.isTypeSupported?.bind(win.MediaRecorder)) !== null;
}
