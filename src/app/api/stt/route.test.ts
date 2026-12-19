import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  user: { id: "u1", verifiedAt: new Date() } as { id: string; verifiedAt: Date | null } | null,
  recent: 0,
  transcribe: vi.fn(async () => ({ text: "Kartamni blokladi", provider: "kotib", model: "kotib-stt", confidence: null })),
  stt: true,
}));

vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("@/server/users/auth", () => ({ getCurrentUser: async () => state.user }));
vi.mock("@/server/analytics", () => ({ track: vi.fn(async () => undefined) }));
vi.mock("@/server/companies/catalog", () => ({
  getCatalog: async () => ({ companies: [{ name: "Hamkorbank", category: "bank" }], topics: [] }),
}));
vi.mock("@/server/stt", () => ({
  getSpeechToText: () => (state.stt ? { name: "kotib", transcribe: state.transcribe } : null),
}));
vi.mock("@/server/stt/web-limits", async () => {
  const real = await vi.importActual<typeof import("@/server/stt/web-limits")>("@/server/stt/web-limits");
  return { ...real, recentWebStt: async () => state.recent };
});

const { POST } = await import("./route");

function request(parts: { audio?: Blob; seconds?: number; lang?: string } = {}) {
  const form = new FormData();
  if (parts.audio !== undefined) form.append("audio", parts.audio, "voice.webm");
  if (parts.seconds !== undefined) form.append("seconds", String(parts.seconds));
  if (parts.lang) form.append("lang", parts.lang);
  return new Request("https://www.fikrhaq.uz/api/stt", { method: "POST", body: form });
}

const smallAudio = () => new Blob([new Uint8Array(1024)], { type: "audio/webm" });

describe("POST /api/stt", () => {
  it("успех: распознанный текст и подсказки из справочника", async () => {
    state.user = { id: "u1", verifiedAt: new Date() };
    state.recent = 0;
    const res = await POST(request({ audio: smallAudio(), seconds: 12, lang: "ru" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ text: "Kartamni blokladi" });
    expect(state.transcribe).toHaveBeenCalledWith(
      expect.objectContaining({ languageHint: "ru", keyterms: expect.arrayContaining(["Click", "Hamkorbank"]) }),
    );
  });

  it("без языка в запросе язык не навязываем — провайдер определит сам", async () => {
    state.transcribe.mockClear();
    await POST(request({ audio: smallAudio(), seconds: 5 }));
    expect(state.transcribe).toHaveBeenCalledWith(expect.objectContaining({ languageHint: undefined }));
  });

  it("не вошёл или номер не подтверждён — 401", async () => {
    state.user = null;
    expect((await POST(request({ audio: smallAudio(), seconds: 5 }))).status).toBe(401);
    state.user = { id: "u1", verifiedAt: null };
    expect((await POST(request({ audio: smallAudio(), seconds: 5 }))).status).toBe(401);
    state.user = { id: "u1", verifiedAt: new Date() };
  });

  it("больше 25 МБ или длиннее 5 минут — 413", async () => {
    const big = new Blob([new Uint8Array(26 * 1024 * 1024)], { type: "audio/webm" });
    expect((await POST(request({ audio: big, seconds: 10 }))).status).toBe(413);
    expect((await POST(request({ audio: smallAudio(), seconds: 301 }))).status).toBe(413);
  });

  it("десятое распознавание за десять минут — 429", async () => {
    state.recent = 10;
    const res = await POST(request({ audio: smallAudio(), seconds: 5 }));
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "rate_limited" });
    state.recent = 0;
  });

  it("пустое или отсутствующее аудио — 400", async () => {
    expect((await POST(request({ seconds: 5 }))).status).toBe(400);
    expect((await POST(request({ audio: new Blob([], { type: "audio/webm" }) }))).status).toBe(400);
  });

  it("распознаватель упал — 502, аудио нигде не оседает", async () => {
    state.transcribe.mockRejectedValueOnce(new Error("kotib 502") as never);
    expect((await POST(request({ audio: smallAudio(), seconds: 5 }))).status).toBe(502);
  });

  it("STT не настроен — 503", async () => {
    state.stt = false;
    expect((await POST(request({ audio: smallAudio(), seconds: 5 }))).status).toBe(503);
    state.stt = true;
  });
});
