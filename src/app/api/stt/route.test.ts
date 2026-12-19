import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  user: { id: "u1", verifiedAt: new Date() } as { id: string; verifiedAt: Date | null } | null,
  recent: 0,
  transcribe: vi.fn(async () => ({ text: "Kartamni blokladi", provider: "kotib", model: "kotib-stt", confidence: null })),
  stt: true,
  tmaUser: { id: "u2", verifiedAt: new Date() } as { id: string; verifiedAt: Date | null } | undefined,
}));

vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("@/server/users/auth", () => ({ getCurrentUser: async () => state.user }));
vi.mock("@/env", () => ({ serverEnv: () => ({ TELEGRAM_BOT_TOKEN: "bot-token" }) }));
vi.mock("@/server/identity", () => ({ findUserByTelegramId: async (id: number) => (id === 42 ? state.tmaUser : undefined) }));
vi.mock("@/server/analytics", () => ({ track: vi.fn(async () => undefined) }));
vi.mock("@/server/companies/popularity", () => ({ companyPopularity: async () => new Map([["hamkorbank", 3]]) }));
vi.mock("@/server/companies/catalog", () => ({
  getCatalog: async () => ({
    companies: [
      { id: "c1", slug: "hamkorbank", name: "Hamkorbank", category: "bank", aliases: ["Хамкор банк"] },
    ],
    topics: [],
  }),
}));
vi.mock("@/server/stt", () => ({
  getSpeechToText: () => (state.stt ? { name: "kotib", transcribe: state.transcribe } : null),
}));
vi.mock("@/server/stt/web-limits", async () => {
  const real = await vi.importActual<typeof import("@/server/stt/web-limits")>("@/server/stt/web-limits");
  return { ...real, recentWebStt: async () => state.recent };
});

const { POST } = await import("./route");
const { signInitData } = await import("@/server/auth/telegram-webapp");

function request(parts: { audio?: Blob; seconds?: number; lang?: string; initData?: string } = {}) {
  const form = new FormData();
  if (parts.audio !== undefined) form.append("audio", parts.audio, "voice.wav");
  if (parts.seconds !== undefined) form.append("seconds", String(parts.seconds));
  if (parts.lang) form.append("lang", parts.lang);
  if (parts.initData) form.append("initData", parts.initData);
  return new Request("https://www.fikrhaq.uz/api/stt", { method: "POST", body: form });
}

/** Подписанный ботом initData — как его присылает Telegram Mini App. */
function initData(telegramId: number): string {
  const fields = {
    user: JSON.stringify({ id: telegramId, first_name: "Ali" }),
    auth_date: String(Math.floor(Date.now() / 1000)),
  };
  const hash = signInitData(fields, "bot-token");
  return new URLSearchParams({ ...fields, hash }).toString();
}

const smallAudio = () => new Blob([new Uint8Array(1024)], { type: "audio/wav" });

describe("POST /api/stt", () => {
  it("успех: распознанный текст и подсказки из справочника", async () => {
    state.user = { id: "u1", verifiedAt: new Date() };
    state.recent = 0;
    const res = await POST(request({ audio: smallAudio(), seconds: 12, lang: "ru" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ text: "Kartamni blokladi", companySlug: null });
    expect(state.transcribe).toHaveBeenCalledWith(
      expect.objectContaining({ languageHint: "ru", keyterms: expect.arrayContaining(["Click", "Hamkorbank"]) }),
    );
  });

  it("правит услышанное название банка и подсказывает компанию форме", async () => {
    state.user = { id: "u1", verifiedAt: new Date() };
    state.recent = 0;
    state.transcribe.mockResolvedValueOnce({
      text: "хамкор банк списал деньги",
      provider: "kotib",
      model: "kotib-stt",
      confidence: null,
    });
    const res = await POST(request({ audio: smallAudio(), seconds: 7 }));
    expect(await res.json()).toEqual({ text: "Hamkorbank списал деньги", companySlug: "hamkorbank" });
  });

  it("без языка в запросе язык не навязываем — провайдер определит сам", async () => {
    state.transcribe.mockClear();
    await POST(request({ audio: smallAudio(), seconds: 5 }));
    expect(state.transcribe).toHaveBeenCalledWith(expect.objectContaining({ languageHint: undefined }));
  });

  it("Mini App: вход по подписанному initData, когда cookie нет", async () => {
    state.user = null;
    state.tmaUser = { id: "u2", verifiedAt: new Date() };
    const res = await POST(request({ audio: smallAudio(), seconds: 5, initData: initData(42) }));
    expect(res.status).toBe(200);
    state.user = { id: "u1", verifiedAt: new Date() };
  });

  it("подделанный initData и неподтверждённый номер в Mini App — 401", async () => {
    state.user = null;
    expect((await POST(request({ audio: smallAudio(), seconds: 5, initData: "user=%7B%22id%22%3A42%7D&hash=" + "0".repeat(64) }))).status).toBe(401);
    state.tmaUser = { id: "u2", verifiedAt: null };
    expect((await POST(request({ audio: smallAudio(), seconds: 5, initData: initData(42) }))).status).toBe(401);
    state.tmaUser = { id: "u2", verifiedAt: new Date() };
    state.user = { id: "u1", verifiedAt: new Date() };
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
