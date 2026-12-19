import { describe, expect, it } from "vitest";
import {
  appendTranscript,
  fileNameFor,
  formatElapsed,
  pickAudioMime,
  recordingSupported,
  RECORD_MAX_SECONDS,
} from "./voice-recorder";

/** Chrome на десктопе умеет только webm, Safari на iPhone — только mp4. */
const chrome = (t: string) => t.startsWith("audio/webm");
const safari = (t: string) => t.startsWith("audio/mp4");

describe("выбор формата записи", () => {
  it("Safari пишет mp4, Chrome — webm", () => {
    expect(pickAudioMime(safari)).toBe("audio/mp4");
    expect(pickAudioMime(chrome)).toBe("audio/webm;codecs=opus");
  });

  it("браузер без поддерживаемых форматов и без MediaRecorder — записи нет", () => {
    expect(pickAudioMime(() => false)).toBeNull();
    expect(pickAudioMime(undefined)).toBeNull();
    expect(recordingSupported({})).toBe(false);
    expect(recordingSupported({ MediaRecorder: { isTypeSupported: chrome } })).toBe(false);
    expect(
      recordingSupported({
        MediaRecorder: { isTypeSupported: chrome },
        navigator: { mediaDevices: { getUserMedia: () => undefined } },
      }),
    ).toBe(true);
  });

  it("имя файла по формату — Kotib смотрит и на расширение", () => {
    expect(fileNameFor("audio/mp4")).toBe("voice.m4a");
    expect(fileNameFor("audio/ogg;codecs=opus")).toBe("voice.ogg");
    expect(fileNameFor("audio/webm;codecs=opus")).toBe("voice.webm");
  });
});

describe("дописывание распознанного текста", () => {
  it("не затирает набранное", () => {
    expect(appendTranscript("Списали 500 000", "деньги не вернулись")).toBe("Списали 500 000 деньги не вернулись");
    expect(appendTranscript("Списали 500 000.", "Деньги не вернулись")).toBe("Списали 500 000.\nДеньги не вернулись");
    expect(appendTranscript("текст  ", " добавка ")).toBe("текст добавка");
  });

  it("в пустое поле кладёт только распознанное, пустое распознавание ничего не меняет", () => {
    expect(appendTranscript("", "Kartam ishlamayapti")).toBe("Kartam ishlamayapti");
    expect(appendTranscript("было", "   ")).toBe("было");
  });
});

describe("таймер", () => {
  it("показывает минуты и секунды, лимит — пять минут", () => {
    expect(formatElapsed(0)).toBe("0:00");
    expect(formatElapsed(65)).toBe("1:05");
    expect(formatElapsed(RECORD_MAX_SECONDS)).toBe("5:00");
  });
});
