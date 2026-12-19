import { describe, expect, it } from "vitest";
import { appendTranscript, formatElapsed, recordingSupported } from "./voice-recorder";

describe("recordingSupported", () => {
  const mic = { mediaDevices: { getUserMedia: () => undefined } };

  it("есть микрофон и AudioContext — запись доступна", () => {
    expect(recordingSupported({ AudioContext: class {}, navigator: mic })).toBe(true);
    expect(recordingSupported({ webkitAudioContext: class {}, navigator: mic })).toBe(true);
  });

  it("нет getUserMedia (Telegram на iOS) — записи нет", () => {
    expect(recordingSupported({ AudioContext: class {}, navigator: { mediaDevices: {} } })).toBe(false);
    expect(recordingSupported({ AudioContext: class {} })).toBe(false);
  });

  it("нет AudioContext — записи нет", () => {
    expect(recordingSupported({ navigator: mic })).toBe(false);
  });
});

describe("appendTranscript", () => {
  it("дописывает к набранному, а не затирает его", () => {
    expect(appendTranscript("Вчера списали", "деньги с карты")).toBe("Вчера списали деньги с карты");
    expect(appendTranscript("Вчера списали деньги.", "Поддержка молчит")).toBe(
      "Вчера списали деньги.\nПоддержка молчит",
    );
    expect(appendTranscript("", "Списали деньги")).toBe("Списали деньги");
    expect(appendTranscript("Текст", "   ")).toBe("Текст");
  });
});

describe("formatElapsed", () => {
  it("показывает минуты и секунды", () => {
    expect(formatElapsed(0)).toBe("0:00");
    expect(formatElapsed(65)).toBe("1:05");
    expect(formatElapsed(300)).toBe("5:00");
  });
});
