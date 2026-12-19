import { describe, expect, it, vi } from "vitest";
import type { ComplaintFeatures } from "@/server/ai/complaint-kind";

const state = vi.hoisted(() => ({
  user: { id: "u1", verifiedAt: new Date(), offerVersion: "2026-12-20" } as {
    id: string;
    verifiedAt: Date | null;
    offerVersion: string | null;
  } | null,
  analyses: 0,
  decision: { status: "ready", kind: "case" } as Record<string, unknown>,
  companySlug: "hamkorbank" as string | null,
  candidates: [] as string[],
  submit: { status: "published", complaint: { number: 42 } } as Record<string, unknown>,
}));

const redirect = vi.hoisted(() => vi.fn((args: unknown) => args));
vi.mock("@/i18n/navigation", () => ({ redirect }));
vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string) => (key === "whenPrefix" ? "Когда" : key),
}));
vi.mock("@/server/analytics", () => ({ track: vi.fn(async () => undefined) }));
vi.mock("@/server/users/web-user", () => ({ currentWebUser: async () => state.user }));
const acceptOfferForUser = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("@/server/offer/consent", () => ({
  acceptOfferForUser,
  accepted: (version: string | null) => version === "2026-12-20",
}));
vi.mock("@/server/complaints/web-limits", () => ({
  analyzeBudgetSpent: (n: number) => n >= 20,
  recentWebAnalyses: async () => state.analyses,
}));
vi.mock("@/server/companies/catalog", () => ({
  getCatalog: async () => ({
    companies: [
      { id: "c1", slug: "hamkorbank", name: "Hamkorbank", category: "bank", aliases: [] },
      { id: "c2", slug: "tbc", name: "TBC Bank", category: "bank", aliases: [] },
    ],
    topics: [{ id: 7, slug: "cards", nameRu: "Карты", nameUz: "Kartalar", category: "bank" }],
  }),
}));
const analyzed = vi.hoisted(() => ({ calls: [] as Record<string, unknown>[] }));
vi.mock("@/server/complaints/intake", () => ({
  analyzeComplaint: async (input: Record<string, unknown>) => {
    analyzed.calls.push(input);
    return {
      classification: { topicSlug: "cards", features: {} as ComplaintFeatures },
      companySlug: state.companySlug,
      candidateSlugs: state.candidates,
      decision: state.decision,
    };
  },
  submitComplaint: async (input: Record<string, unknown>) => {
    analyzed.calls.push({ submit: input });
    return state.submit;
  },
}));

const { submitReviewAction } = await import("./actions");

function form(fields: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  return f;
}

const good = {
  locale: "ru",
  text: "Вчера списали 200 000 сум с карты, поддержка молчит",
  companySlug: "hamkorbank",
};

describe("submitReviewAction", () => {
  it("публикует и уводит на страницу отзыва", async () => {
    state.user = { id: "u1", verifiedAt: new Date(), offerVersion: "2026-12-20" };
    state.submit = { status: "published", complaint: { number: 42 } };
    analyzed.calls = [];
    await submitReviewAction({}, form({ ...good, when: "вчера вечером", ask: "вернуть деньги" }));
    expect(redirect).toHaveBeenCalledWith({ href: "/c/42", locale: "ru" });
    const submit = analyzed.calls.find((c) => "submit" in c)?.submit as Record<string, unknown>;
    expect(submit).toMatchObject({ authorId: "u1", companyId: "c1", topicId: 7, source: "web", ask: "вернуть деньги" });
    // «Когда» попадает в текст отзыва, а не в поле даты.
    expect(String(submit.rawText)).toContain("Когда: вчера вечером");
  });

  it("без входа и без подтверждённого номера не публикует", async () => {
    state.user = null;
    expect(await submitReviewAction({}, form(good))).toMatchObject({ error: "unauthorized" });
    state.user = { id: "u1", verifiedAt: null, offerVersion: "2026-12-20" };
    expect(await submitReviewAction({}, form(good))).toMatchObject({ error: "unauthorized" });
    state.user = { id: "u1", verifiedAt: new Date(), offerVersion: "2026-12-20" };
  });

  it("первый отзыв без галочки оферты не публикуется, с галочкой — публикуется", async () => {
    state.user = { id: "u1", verifiedAt: new Date(), offerVersion: null };
    state.submit = { status: "published", complaint: { number: 43 } };
    expect(await submitReviewAction({}, form(good))).toMatchObject({ error: "offer" });

    redirect.mockClear();
    await submitReviewAction({}, form({ ...good, offer: "on" }));
    expect(redirect).toHaveBeenCalledWith({ href: "/c/43", locale: "ru" });
    expect(acceptOfferForUser).toHaveBeenCalledWith("u1", "web");
    state.user = { id: "u1", verifiedAt: new Date(), offerVersion: "2026-12-20" };
  });

  it("слишком короткий текст возвращается в форму вместе с введённым", async () => {
    const res = await submitReviewAction({}, form({ ...good, text: "плохо" }));
    expect(res).toMatchObject({ error: "short", text: "плохо", companySlug: "hamkorbank" });
  });

  it("вопрос арбитра показывается один раз и запоминается", async () => {
    state.decision = { status: "need", missing: "when_or_ask" };
    const res = await submitReviewAction({}, form(good));
    expect(res).toMatchObject({ need: "when_or_ask", askedMissing: ["when_or_ask"] });

    analyzed.calls = [];
    await submitReviewAction({}, form({ ...good, askedMissing: "when_or_ask" }));
    expect(analyzed.calls[0]).toMatchObject({ askedMissing: ["when_or_ask"] });
    state.decision = { status: "ready", kind: "case" };
  });

  it("оскорбления не публикуем", async () => {
    state.decision = { status: "blocked", reason: "insult" };
    expect(await submitReviewAction({}, form(good))).toMatchObject({ blocked: "insult" });
    state.decision = { status: "ready", kind: "case" };
  });

  it("компания не определилась — просим выбрать и показываем кандидатов", async () => {
    state.companySlug = null;
    state.candidates = ["tbc"];
    const res = await submitReviewAction({}, form({ locale: "ru", text: good.text }));
    expect(res).toMatchObject({ error: "company", candidates: [{ slug: "tbc", name: "TBC Bank" }] });
    state.companySlug = "hamkorbank";
    state.candidates = [];
  });

  it("лимит отзывов на аккаунт возвращает текст лимита", async () => {
    state.submit = { status: "limit", window: "hour" };
    expect(await submitReviewAction({}, form(good))).toMatchObject({ error: "limit_hour" });
    state.submit = { status: "limit", window: "day" };
    expect(await submitReviewAction({}, form(good))).toMatchObject({ error: "limit_day" });
    state.submit = { status: "published", complaint: { number: 42 } };
  });

  it("исчерпанный бюджет LLM не ломает отправку — разбираем эвристиками", async () => {
    state.analyses = 50;
    analyzed.calls = [];
    await submitReviewAction({}, form(good));
    expect(analyzed.calls[0]).toMatchObject({ useLlm: false });
    state.analyses = 0;
  });

  it("компанию, выбранную человеком, передаём как выбранную им", async () => {
    analyzed.calls = [];
    await submitReviewAction({}, form(good));
    expect(analyzed.calls[0]).toMatchObject({ companySlug: "hamkorbank", companyPickedByUser: true });
  });
});
