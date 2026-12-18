import { describe, expect, it, vi } from "vitest";
import ru from "../../../../messages/ru.json";
import uz from "../../../../messages/uz.json";
import type { ComplaintFeatures } from "@/server/ai/complaint-kind";
import { botT, type BotLang } from "../i18n";

vi.mock("@/server/identity", () => ({ setUserLang: vi.fn(async () => undefined) }));
vi.mock("../files", () => ({ downloadTelegramFile: vi.fn(), storeComplaintFile: vi.fn() }));
vi.mock("@/server/ai/screenshot", () => ({ canReadScreenshots: () => false, readComplaintImage: async () => null }));
vi.mock("../background", () => ({
  runInBackground: async (_ctx: unknown, _label: string, task: () => Promise<void>) => task(),
}));
vi.mock("@/server/complaints/queries", () => ({ countRecentComplaints: async () => ({ hour: 0, day: 0 }) }));
vi.mock("@/server/llm", () => ({ getLlm: () => null }));
vi.mock("@/server/analytics", () => ({ track: vi.fn(async () => undefined) }));
vi.mock("@/server/stt", () => ({ getSpeechToText: () => null }));
vi.mock("@/server/complaints/create", () => ({ createComplaint: vi.fn() }));
const hamkor = { id: "c1", slug: "hamkorbank", name: "Hamkorbank", category: "bank", aliases: [] };
vi.mock("@/server/companies/catalog", () => ({
  getCatalog: async () => ({
    companies: [hamkor],
    topics: [{ id: 1, slug: "other", nameRu: "Другое", nameUz: "Boshqa", category: null }],
  }),
  searchCompanies: () => [hamkor],
}));
const features: ComplaintFeatures = { hasCompany: false, hasEvent: true, hasWhen: true, hasAsk: true, personal: true };
vi.mock("@/server/ai/classify", () => ({
  classifyComplaint: async () => ({
    companySlug: null,
    companyConfidence: 0,
    candidateSlugs: [],
    topicSlug: "other",
    amountUzs: 200_000,
    urgency: "normal",
    riskFlags: { fraud: false, regulator: false, churn: false },
    title: "Списание",
    features,
    source: "llm",
  }),
}));

const { handleText, onOtherCompany, onPickCompany } = await import("./intake");

/** Все строки словаря бота: по ним узнаём, на каком языке ушло сообщение. */
function botStrings(messages: { bot: object }): Set<string> {
  const out = new Set<string>();
  const walk = (node: unknown) => {
    if (typeof node === "string") out.add(node.split("{")[0]!.trim());
    else if (node && typeof node === "object") Object.values(node).forEach(walk);
  };
  walk(messages.bot);
  out.delete("");
  return out;
}
const STRINGS = { ru: botStrings(ru), uz: botStrings(uz) };

function makeCtx(lang: BotLang) {
  const texts: string[] = [];
  const session: Record<string, unknown> = { step: "awaiting_problem", lang, langManual: true };
  const ctx = {
    user: { id: "u1", verifiedAt: new Date() },
    lang,
    t: botT(lang),
    session,
    chat: { id: 1 },
    callbackQuery: { message: { chat: { id: 1 }, message_id: 9 } },
    api: {
      sendChatAction: async () => true,
      editMessageText: vi.fn(async (_c: number, _m: number, text: string, _extra?: unknown) => {
        texts.push(text);
        return true;
      }),
    },
    answerCallbackQuery: vi.fn(async () => true),
    editMessageReplyMarkup: vi.fn(async () => true),
    reply: vi.fn(async (text: string, _extra?: unknown) => {
      texts.push(text);
      return { chat: { id: 1 }, message_id: texts.length };
    }),
  };
  return { ctx, texts, session };
}

/** Сообщение начинается с фразы из словаря «чужого» языка, а не своего. */
function foreign(text: string, lang: BotLang): boolean {
  const other = lang === "ru" ? "uz" : "ru";
  const starts = (set: Set<string>) => [...set].some((s) => s.length > 6 && text.startsWith(s));
  return starts(STRINGS[other]) && !starts(STRINGS[lang]);
}

describe("language chosen with /lang", () => {
  it.each([
    ["ru", "Kecha kartamdan 200 000 so'm yechildi, pulni qaytarishlarini so'rayman", "company.type"],
    ["uz", "Вчера с карты списали 200 000 сум, прошу вернуть деньги", "company.type"],
  ] as const)("%s: the whole scenario speaks it, whatever the text language", async (lang, text, key) => {
    const { ctx, texts, session } = makeCtx(lang);

    await handleText(ctx as never, text);
    await onOtherCompany(ctx as never);
    await handleText(ctx as never, "Hamkor");
    await onPickCompany(ctx as never, "hamkorbank");

    expect(texts).toContain(botT(lang)(key));
    expect(texts.length).toBeGreaterThanOrEqual(4);
    expect(texts.filter((t) => foreign(t, lang))).toEqual([]);
    expect(session.lang).toBe(lang);
    expect(ctx.lang).toBe(lang);
  });
});
