import { describe, expect, it } from "vitest";
import { z } from "zod";
import { selectProvider, wrapBackend } from "./index";
import { extractJson, jsonInstruction, parseJsonOutput } from "./json";
import { parseSpekoCompletion } from "./speko";
import type { LlmBackend } from "./types";

const Schema = z.object({ slug: z.string().nullable(), urgency: z.enum(["low", "high"]) });

describe("json helpers", () => {
  it("parses plain, fenced and wrapped json", () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
    expect(extractJson('```json\n{"a":2}\n```')).toEqual({ a: 2 });
    expect(extractJson('Here you go: {"a":3} done')).toEqual({ a: 3 });
    expect(extractJson("no json")).toBeUndefined();
  });

  it("validates against the schema", () => {
    expect(parseJsonOutput(Schema, '{"slug":null,"urgency":"high"}')).toEqual({ slug: null, urgency: "high" });
    expect(parseJsonOutput(Schema, '{"slug":"x","urgency":"meh"}')).toBeNull();
    expect(parseJsonOutput(Schema, null)).toBeNull();
  });

  it("mentions json and the schema fields", () => {
    const text = jsonInstruction(Schema);
    expect(text).toMatch(/json/);
    expect(text).toContain('"urgency"');
  });
});

describe("speko completion parsing", () => {
  it("takes text from the done event", () => {
    const sse = [
      'event: meta\ndata: {"provider":"openai"}',
      'event: delta\ndata: {"text":"Hel"}',
      'event: delta\ndata: {"text":"lo"}',
      'event: done\ndata: {"text":"Hello","provider":"openai","model":"x"}',
    ].join("\n\n");
    expect(parseSpekoCompletion(sse)).toBe("Hello");
  });

  it("falls back to deltas and to plain json", () => {
    expect(parseSpekoCompletion('data: {"type":"delta","text":"a"}\n\ndata: {"type":"delta","text":"b"}')).toBe("ab");
    expect(parseSpekoCompletion('{"text":"ok"}')).toBe("ok");
  });

  it("throws on a stream error", () => {
    expect(() => parseSpekoCompletion('event: error\ndata: {"message":"no credit"}')).toThrow();
  });
});

describe("provider selection", () => {
  it("honours LLM_PROVIDER only when its key is set", () => {
    expect(selectProvider({ LLM_PROVIDER: "deepseek", DEEPSEEK_API_KEY: "k" })).toBe("deepseek");
    expect(selectProvider({ LLM_PROVIDER: "anthropic", DEEPSEEK_API_KEY: "k" })).toBeNull();
    expect(selectProvider({ LLM_PROVIDER: "none", DEEPSEEK_API_KEY: "k" })).toBeNull();
  });

  it("defaults to the first configured provider", () => {
    expect(selectProvider({ SPEKO_API_KEY: "s", ANTHROPIC_API_KEY: "a" })).toBe("anthropic");
    expect(selectProvider({})).toBeNull();
  });
});

describe("wrapBackend", () => {
  const backend = (impl: LlmBackend["complete"]): LlmBackend => ({ name: "deepseek", complete: impl });

  it("returns null instead of throwing", async () => {
    const llm = wrapBackend(backend(async () => { throw new Error("boom"); }));
    expect(await llm.completeText({ tier: "fast", system: "s", user: "u" })).toBeNull();
  });

  it("asks for json and validates", async () => {
    let seen: Parameters<LlmBackend["complete"]>[0] | undefined;
    const llm = wrapBackend(backend(async (req) => { seen = req; return '{"slug":"tbc-bank","urgency":"low"}'; }));
    expect(await llm.completeJson(Schema, { tier: "fast", system: "sys", user: "u" })).toEqual({ slug: "tbc-bank", urgency: "low" });
    expect(seen?.json).toBe(true);
    expect(seen?.system).toMatch(/^sys[\s\S]*json/);
  });

  it("masks cards and phones before anything reaches the provider", async () => {
    let seen: Parameters<LlmBackend["complete"]>[0] | undefined;
    const llm = wrapBackend(backend(async (req) => { seen = req; return "ok"; }));
    await llm.completeText({ tier: "fast", system: "s", user: "Карта 8600 1234 5678 9012, звоните +998 90 123 45 67" });
    expect(seen?.user).not.toContain("8600 1234");
    expect(seen?.user).not.toContain("123 45 67");
    expect(seen?.user).toContain("9012");
  });
});
