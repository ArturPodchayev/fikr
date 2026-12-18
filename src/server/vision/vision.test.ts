import { afterEach, describe, expect, it, vi } from "vitest";
import type { ServerEnv } from "@/env";
import { GeminiVision, thinkingConfigFor } from "./gemini";
import { selectVisionProvider } from "./index";

const req = { image: new Uint8Array([1, 2, 3]), mimeType: "image/jpeg" as const, system: "s", prompt: "p" };

describe("selectVisionProvider", () => {
  it("uses Gemini when there is a key, independently of LLM_PROVIDER", () => {
    expect(selectVisionProvider({ GEMINI_API_KEY: "k", LLM_PROVIDER: "deepseek" } as ServerEnv)).toBe("gemini");
    expect(selectVisionProvider({ VISION_PROVIDER: "gemini" } as ServerEnv)).toBeNull();
    expect(selectVisionProvider({ VISION_PROVIDER: "none", GEMINI_API_KEY: "k" } as ServerEnv)).toBeNull();
  });
});

describe("GeminiVision", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("picks the thinking parameter by model generation", () => {
    expect(thinkingConfigFor("gemini-2.5-flash")).toEqual({ thinkingBudget: 0 });
    expect(thinkingConfigFor("gemini-3.5-flash-lite")).toEqual({ thinkingLevel: "minimal" });
  });

  it("sends the image inline and joins the text parts", async () => {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      expect(body.contents[0].parts[0].inline_data).toEqual({ mime_type: "image/jpeg", data: "AQID" });
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "Karta " }, { text: "bloklandi" }] } }] }));
    });
    vi.stubGlobal("fetch", fetchMock);
    expect(await new GeminiVision("k").readImage(req)).toBe("Karta bloklandi");
    expect(fetchMock.mock.calls[0]![0]).toContain("gemini-3.5-flash-lite:generateContent");
  });

  it("returns null on HTTP errors and network failures, so the photo is just attached", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("quota", { status: 429 })));
    expect(await new GeminiVision("k").readImage(req)).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new Error("ECONNRESET");
    }));
    expect(await new GeminiVision("k").readImage(req)).toBeNull();
  });

  it("a safety refusal returns blockedText (the image is surely not a receipt)", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ candidates: [{ finishReason: "IMAGE_SAFETY" }] }))));
    expect(await new GeminiVision("k").readImage({ ...req, blockedText: "BLOCKED" })).toBe("BLOCKED");
    expect(await new GeminiVision("k").readImage(req)).toBeNull();
  });

  it("asks for JSON when requested", async () => {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      expect(JSON.parse(String(init.body)).generationConfig.responseMimeType).toBe("application/json");
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "{}" }] } }] }));
    });
    vi.stubGlobal("fetch", fetchMock);
    await new GeminiVision("k").readImage({ ...req, json: true });
    expect(fetchMock).toHaveBeenCalled();
  });
});
