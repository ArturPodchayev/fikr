/**
 * Чистая часть голосового ввода в браузере: проверка возможностей,
 * имя файла и дописывание распознанного текста. Запись идёт через
 * AudioContext в WAV (см. `@/lib/wav`), MediaRecorder не используется.
 */

export { RECORD_MAX_BYTES, RECORD_MAX_SECONDS } from "./wav";

/** Kotib смотрит и на имя файла — отдаём .wav. */
export const RECORD_FILE_NAME = "voice.wav";
export const RECORD_CONTENT_TYPE = "audio/wav";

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

/**
 * Запись возможна только с getUserMedia и AudioContext. В Telegram на iOS
 * микрофона у веб-вью нет — там вместо кнопки показываем ссылку на бота.
 */
export function recordingSupported(win: {
  AudioContext?: unknown;
  webkitAudioContext?: unknown;
  navigator?: { mediaDevices?: { getUserMedia?: unknown } };
}): boolean {
  if (typeof win.navigator?.mediaDevices?.getUserMedia !== "function") return false;
  return Boolean(win.AudioContext ?? win.webkitAudioContext);
}
