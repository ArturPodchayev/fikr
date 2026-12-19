import { describe, expect, it } from "vitest";
import {
  concatFloat32,
  downsample,
  encodeWav,
  floatToPcm16,
  samplesToSeconds,
  WAV_SAMPLE_RATE,
} from "./wav";

function text(bytes: Uint8Array, offset: number, length: number): string {
  return String.fromCharCode(...bytes.slice(offset, offset + length));
}

describe("downsample", () => {
  it("48 кГц → 16 кГц: втрое меньше отсчётов, среднее по тройкам", () => {
    const input = Float32Array.from([0, 0.3, 0.6, 1, 1, 1]);
    const out = downsample(input, 48_000, 16_000);
    expect(out.length).toBe(2);
    expect(out[0]).toBeCloseTo(0.3, 5);
    expect(out[1]).toBeCloseTo(1, 5);
  });

  it("44,1 кГц даёт примерно 16 кГц", () => {
    const out = downsample(new Float32Array(44_100), 44_100);
    expect(out.length).toBeGreaterThan(15_900);
    expect(out.length).toBeLessThanOrEqual(16_000);
  });

  it("частоту ниже целевой не трогает", () => {
    const input = new Float32Array(100);
    expect(downsample(input, 8_000)).toBe(input);
  });
});

describe("floatToPcm16", () => {
  it("переводит в int16 и обрезает всплески", () => {
    expect(floatToPcm16(0)).toBe(0);
    expect(floatToPcm16(1)).toBe(32767);
    expect(floatToPcm16(-1)).toBe(-32768);
    expect(floatToPcm16(5)).toBe(32767);
    expect(floatToPcm16(-5)).toBe(-32768);
  });
});

describe("encodeWav", () => {
  it("пишет заголовок RIFF/WAVE с 16 кГц, моно, 16 бит", () => {
    const bytes = encodeWav(new Float32Array(1_600));
    const view = new DataView(bytes.buffer);
    expect(text(bytes, 0, 4)).toBe("RIFF");
    expect(text(bytes, 8, 4)).toBe("WAVE");
    expect(text(bytes, 12, 4)).toBe("fmt ");
    expect(text(bytes, 36, 4)).toBe("data");
    expect(view.getUint16(20, true)).toBe(1); // PCM
    expect(view.getUint16(22, true)).toBe(1); // моно
    expect(view.getUint32(24, true)).toBe(WAV_SAMPLE_RATE);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(3_200);
    expect(bytes.length).toBe(44 + 3_200);
    expect(view.getUint32(4, true)).toBe(bytes.length - 8);
  });

  it("кладёт отсчёты little-endian", () => {
    const bytes = encodeWav(Float32Array.from([1, -1]));
    const view = new DataView(bytes.buffer);
    expect(view.getInt16(44, true)).toBe(32767);
    expect(view.getInt16(46, true)).toBe(-32768);
  });

  it("пять минут укладываются в лимит Kotib (25 МБ)", () => {
    expect(44 + WAV_SAMPLE_RATE * 2 * 300).toBeLessThan(25 * 1024 * 1024);
  });
});

describe("concatFloat32 и таймер", () => {
  it("склеивает куски по порядку", () => {
    const out = concatFloat32([Float32Array.from([1, 2]), Float32Array.from([3])]);
    expect(Array.from(out)).toEqual([1, 2, 3]);
  });

  it("считает секунды по числу отсчётов", () => {
    expect(samplesToSeconds(WAV_SAMPLE_RATE * 2)).toBe(2);
  });
});
