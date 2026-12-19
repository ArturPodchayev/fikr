/**
 * Кодирование записи в WAV (PCM 16 бит, 16 кГц, моно) — формат, который Kotib AI
 * принимает везде. webm/opus не отправляем никогда: его нет в списке форматов Kotib.
 * Чистые функции, чтобы их можно было проверить тестами без браузера.
 */

/** Kotib: 16 кГц достаточно для речи, 5 минут ≈ 9,6 МБ (32 000 байт/с). */
export const WAV_SAMPLE_RATE = 16_000;
export const RECORD_MAX_SECONDS = 5 * 60;
export const RECORD_MAX_BYTES = 25 * 1024 * 1024;

/**
 * Приведение к 16 кГц усреднением соседних отсчётов (простой антиалиасинг).
 * Частота микрофона выше целевой всегда (44,1 / 48 кГц), но на всякий случай
 * более низкую отдаём как есть.
 */
export function downsample(input: Float32Array, inputRate: number, targetRate = WAV_SAMPLE_RATE): Float32Array {
  if (inputRate <= targetRate) return input;
  const ratio = inputRate / targetRate;
  const length = Math.floor(input.length / ratio);
  const out = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const from = Math.floor(i * ratio);
    const to = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = from; j < to; j += 1) sum += input[j]!;
    out[i] = to > from ? sum / (to - from) : 0;
  }
  return out;
}

export function concatFloat32(chunks: Float32Array[]): Float32Array {
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Float32Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

/** -1…1 → int16 с ограничением: громкий звук не должен «переворачиваться». */
export function floatToPcm16(sample: number): number {
  const clamped = Math.max(-1, Math.min(1, sample));
  return Math.round(clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff);
}

/** Готовый WAV-файл: 44 байта заголовка RIFF + PCM16 моно. */
export function encodeWav(samples: Float32Array, sampleRate = WAV_SAMPLE_RATE): Uint8Array {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const ascii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };
  ascii(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  view.setUint32(16, 16, true); // длина fmt-блока
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // моно
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // байт в секунду
  view.setUint16(32, 2, true); // байт на кадр
  view.setUint16(34, 16, true); // бит на отсчёт
  ascii(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i += 1) {
    view.setInt16(44 + i * 2, floatToPcm16(samples[i]!), true);
  }
  return bytes;
}

/** Секунды записи по числу отсчётов — показываем таймер и режем по лимиту. */
export function samplesToSeconds(count: number, sampleRate = WAV_SAMPLE_RATE): number {
  return count / sampleRate;
}
