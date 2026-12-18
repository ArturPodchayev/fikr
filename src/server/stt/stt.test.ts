import { describe, expect, it } from "vitest";
import { FallbackStt, isAcceptable } from "./fallback";
import { parseTranscribeResponse } from "./speko";
import type { SpeechToText, Transcript } from "./types";

const input = {
  audio: new Uint8Array([1, 2, 3]),
  contentType: "audio/ogg",
  languageHint: "uz" as const,
};

function fake(name: string, result: Transcript | Error): SpeechToText {
  return {
    name,
    async transcribe() {
      if (result instanceof Error) throw result;
      return result;
    },
  };
}

describe("parseTranscribeResponse", () => {
  it("reads the done event from an SSE stream", () => {
    const sse = [
      "event: meta",
      'data: {"provider":"elevenlabs"}',
      "",
      "event: transcript",
      'data: {"text":"Kartam blok"}',
      "",
      "event: done",
      'data: {"text":"Kartam bloklandi","provider":"elevenlabs","model":"scribe_v2","confidence":0.91}',
      "",
    ].join("\n");
    expect(parseTranscribeResponse(sse, "text/event-stream")).toMatchObject({
      text: "Kartam bloklandi",
      provider: "elevenlabs",
      confidence: 0.91,
    });
  });

  it("falls back to the last transcript event when done is missing", () => {
    const sse = 'event: transcript\ndata: {"text":"Salom"}\n\n';
    expect(parseTranscribeResponse(sse, "text/event-stream").text).toBe("Salom");
  });

  it("throws on an error event", () => {
    expect(() =>
      parseTranscribeResponse('event: error\ndata: {"code":"unsupported_media"}\n\n', "text/event-stream"),
    ).toThrow(/unsupported_media/);
  });

  it("reads plain JSON", () => {
    expect(
      parseTranscribeResponse('{"text":"Привет","confidence":null}', "application/json").text,
    ).toBe("Привет");
  });
});

describe("FallbackStt", () => {
  const good: Transcript = { text: "Kartam bloklandi", provider: "b", confidence: 0.9 };
  const silent = () => {};

  it("skips failing and low-confidence providers", async () => {
    const stt = new FallbackStt(
      [
        fake("a", new Error("415 unsupported_media")),
        fake("weak", { text: "kar...", provider: "weak", confidence: 0.2 }),
        fake("b", good),
      ],
      silent,
    );
    await expect(stt.transcribe(input)).resolves.toEqual(good);
  });

  it("returns the best weak result when nothing is confident", async () => {
    const stt = new FallbackStt(
      [
        fake("w1", { text: "один", provider: "w1", confidence: 0.1 }),
        fake("w2", { text: "два", provider: "w2", confidence: 0.3 }),
      ],
      silent,
    );
    await expect(stt.transcribe(input)).resolves.toMatchObject({ provider: "w2" });
  });

  it("throws when every provider fails", async () => {
    const stt = new FallbackStt([fake("a", new Error("boom"))], silent);
    await expect(stt.transcribe(input)).rejects.toThrow(/all providers failed/);
  });

  it("stops starting providers once the time budget is spent", async () => {
    const slow: SpeechToText = {
      name: "slow",
      transcribe: () => new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 30)),
    };
    const never = fake("never", good);
    const stt = new FallbackStt([slow, never], silent, { startBudgetMs: 10 });
    await expect(stt.transcribe(input)).rejects.toThrow(/all providers failed/);
  });

  it("treats empty text as unacceptable even without confidence", () => {
    expect(isAcceptable({ text: " . ", provider: "x", confidence: null })).toBe(false);
  });
});
