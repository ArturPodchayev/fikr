import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/identity", () => ({ setUserLang: vi.fn(async () => undefined) }));
vi.mock("../files", () => ({ downloadTelegramFile: vi.fn(), storeComplaintFile: vi.fn() }));
vi.mock("../background", () => ({
  runInBackground: async (_c: unknown, _l: string, task: () => Promise<void>) => task(),
}));
vi.mock("@/server/complaints/queries", () => ({ countRecentComplaints: async () => ({ hour: 0, day: 0 }) }));
vi.mock("@/server/analytics", () => ({ track: vi.fn(async () => undefined) }));
vi.mock("@/server/llm", () => ({ getLlm: () => null }));
vi.mock("@/server/companies/catalog", () => ({ getCatalog: async () => ({ companies: [], topics: [] }), searchCompanies: () => [] }));
const stt = vi.hoisted(() => ({ getSpeechToText: vi.fn(() => ({ name: "kotib", transcribe: vi.fn() })) }));
vi.mock("@/server/stt", () => stt);

const { startVoice } = await import("./intake");

function makeCtx() {
  const texts: string[] = [];
  return {
    texts,
    ctx: {
      user: { id: "u1", verifiedAt: new Date() },
      lang: "ru",
      t: (key: string, values?: Record<string, unknown>) => (values?.max ? `${key}:${values.max}` : key),
      session: { step: "awaiting_problem", langManual: true },
      chat: { id: 1 },
      api: { sendChatAction: async () => true },
      reply: vi.fn(async (text: string) => {
        texts.push(text);
        return { chat: { id: 1 }, message_id: texts.length };
      }),
    },
  };
}

describe("границы голосового", () => {
  it("длиннее 5 минут — просим записать покороче, распознавание не трогаем", async () => {
    const { ctx, texts } = makeCtx();
    await startVoice(ctx as never, { file_id: "f", file_unique_id: "u", duration: 301 });
    expect(texts).toEqual(["intake.voiceTooLong:5"]);
    expect(stt.getSpeechToText).not.toHaveBeenCalled();
  });

  it("файл тяжелее 25 МБ — та же вежливая просьба", async () => {
    const { ctx, texts } = makeCtx();
    await startVoice(ctx as never, { file_id: "f", file_unique_id: "u", duration: 30, file_size: 26 * 1024 * 1024 });
    expect(texts).toEqual(["intake.voiceTooBig"]);
  });

  it("без настроенного STT — просим написать текстом, а не молчим", async () => {
    stt.getSpeechToText.mockReturnValueOnce(null as never);
    const { ctx, texts } = makeCtx();
    await startVoice(ctx as never, { file_id: "f", file_unique_id: "u", duration: 20 });
    expect(texts).toEqual(["intake.voiceUnavailable"]);
  });
});
