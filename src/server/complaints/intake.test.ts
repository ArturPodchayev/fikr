import { describe, expect, it, vi } from "vitest";
import type { ComplaintFeatures } from "@/server/ai/complaint-kind";
import type { Catalog } from "@/server/companies/catalog";

const recent = vi.hoisted(() => ({ counts: { hour: 0, day: 0 } }));
vi.mock("./queries", () => ({ countRecentComplaints: async () => recent.counts }));
const create = vi.hoisted(() => ({ createComplaint: vi.fn(async () => ({ id: "x", number: 7, piiMasked: false, kind: "case" })) }));
vi.mock("./create", () => create);
const classified = vi.hoisted(() => ({
  features: null as ComplaintFeatures | null,
  company: "hamkorbank" as string | null,
  confidence: 0.95,
  seen: [] as string[],
}));
vi.mock("@/server/ai/classify", () => ({
  classifyComplaint: async (text: string) => {
    classified.seen.push(text);
    return {
      companySlug: classified.company,
      companyConfidence: classified.confidence,
      candidateSlugs: classified.company ? [classified.company] : [],
      topicSlug: "other",
      amountUzs: null,
      urgency: "normal",
      riskFlags: { fraud: false, regulator: false, churn: false },
      title: "Карта",
      features: classified.features,
      incidentDate: null,
      audience: "retail" as const,
      source: "llm",
    };
  },
}));

const { analyzeComplaint, decideIntake, submitComplaint } = await import("./intake");

const catalog = { companies: [], topics: [] } as unknown as Catalog;
const full: ComplaintFeatures = { hasCompany: true, hasEvent: true, hasWhen: true, hasAsk: true, personal: true };

describe("decideIntake", () => {
  it("полный случай — к публикации как дело", () => {
    expect(decideIntake(full, { companyKnown: true })).toEqual({ status: "ready", kind: "case" });
  });

  it("не личный случай — сигнал", () => {
    expect(decideIntake({ ...full, personal: false }, { companyKnown: true })).toEqual({
      status: "ready",
      kind: "signal",
    });
  });

  it("нет события — один вопрос, а после повтора публикуем сигналом", () => {
    const f = { ...full, hasEvent: false };
    expect(decideIntake(f, { companyKnown: true })).toEqual({ status: "need", missing: "event" });
    // Случая не видно и после вопроса: это мнение. В блок сбоев — да, в очередь
    // с таймером и в рейтинг компании — нет.
    expect(decideIntake(f, { companyKnown: true, askedMissing: ["event"] })).toEqual({
      status: "ready",
      kind: "signal",
    });
  });

  it("без компании не публикуем даже после вопроса: просим назвать компанию", () => {
    const f = { ...full, hasCompany: false, hasEvent: false };
    expect(decideIntake(f, { companyKnown: false, askedMissing: ["event"] })).toEqual({
      status: "need",
      missing: "company",
    });
  });

  it("нет «когда» и «чего хотите» — спрашиваем один раз, потом публикуем", () => {
    const f = { ...full, hasWhen: false, hasAsk: false };
    expect(decideIntake(f, { companyKnown: true })).toEqual({ status: "need", missing: "when_or_ask" });
    expect(decideIntake(f, { companyKnown: true, askedMissing: ["when_or_ask"] })).toEqual({
      status: "ready",
      kind: "case",
    });
  });

  it("оскорбления и частное лицо не публикуем", () => {
    expect(decideIntake({ ...full, blocked: "insult" }, { companyKnown: true })).toEqual({
      status: "blocked",
      reason: "insult",
    });
    expect(decideIntake({ ...full, blocked: "private_person" }, { companyKnown: false })).toEqual({
      status: "blocked",
      reason: "private_person",
    });
  });
});

describe("analyzeComplaint", () => {
  it("в классификатор уходит замаскированный текст, компания берётся при высокой уверенности", async () => {
    classified.features = full;
    classified.company = "hamkorbank";
    classified.confidence = 0.95;
    classified.seen = [];
    const out = await analyzeComplaint({
      text: "Списали деньги с карты 8600 1234 5678 9012, тел +998901234567",
      catalog,
      useLlm: true,
    });
    expect(classified.seen[0]).not.toContain("8600 1234 5678 9012");
    expect(classified.seen[0]).not.toContain("901234567");
    expect(out.companySlug).toBe("hamkorbank");
    expect(out.decision).toEqual({ status: "ready", kind: "case" });
  });

  it("компанию, выбранную человеком, классификация не перебивает", async () => {
    classified.features = full;
    classified.company = "tbc";
    classified.confidence = 0.99;
    const out = await analyzeComplaint({
      text: "Перевод завис",
      catalog,
      useLlm: false,
      companySlug: "hamkorbank",
      companyPickedByUser: true,
    });
    expect(out.companySlug).toBe("hamkorbank");
  });

  it("низкая уверенность — компания остаётся незаданной", async () => {
    classified.features = full;
    classified.company = "tbc";
    classified.confidence = 0.2;
    const out = await analyzeComplaint({ text: "Перевод завис", catalog, useLlm: false });
    expect(out.companySlug).toBeNull();
  });

  it("ответ про «когда» и «чего хотите» засчитывается как заполненный пункт", async () => {
    classified.features = { ...full, hasWhen: false, hasAsk: false };
    classified.company = "hamkorbank";
    classified.confidence = 0.95;
    const out = await analyzeComplaint({
      text: "Списали деньги",
      catalog,
      useLlm: false,
      ask: "Вернуть деньги",
      incidentDate: "2026-12-18",
    });
    expect(out.decision).toEqual({ status: "ready", kind: "case" });
    expect(out.classification.incidentDate).toBe("2026-12-18");
  });

  it("текст со скриншота не блокируем как рекламу", async () => {
    classified.features = { ...full, blocked: "ad" };
    const out = await analyzeComplaint({ text: "Скидка 50%", catalog, useLlm: false, fromImage: true });
    expect(out.decision).toEqual({ status: "ready", kind: "case" });
  });
});

describe("submitComplaint", () => {
  const input = {
    authorId: "u1",
    companyId: "c1",
    topicId: 1,
    lang: "ru" as const,
    source: "web" as const,
    rawText: "Списали деньги с карты вчера, хочу вернуть",
    classification: {
      companySlug: "hamkorbank",
      companyConfidence: 0.95,
      candidateSlugs: [],
      topicSlug: "other",
      amountUzs: null,
      urgency: "normal" as const,
      riskFlags: { fraud: false, regulator: false, churn: false },
      title: "Карта",
      features: full,
      audience: "retail" as const,
      source: "llm" as const,
    },
  };

  it("публикует и возвращает созданный отзыв", async () => {
    recent.counts = { hour: 0, day: 0 };
    create.createComplaint.mockClear();
    const res = await submitComplaint(input);
    expect(res.status).toBe("published");
    expect(create.createComplaint).toHaveBeenCalledWith(expect.objectContaining({ kind: "case" }));
  });

  it("лимит на аккаунт срабатывает до записи в БД", async () => {
    recent.counts = { hour: 9, day: 9 };
    create.createComplaint.mockClear();
    const res = await submitComplaint(input);
    expect(res).toEqual({ status: "limit", window: "hour" });
    expect(create.createComplaint).not.toHaveBeenCalled();
  });

  it("оскорбления не публикуем даже на последнем шаге", async () => {
    recent.counts = { hour: 0, day: 0 };
    create.createComplaint.mockClear();
    const res = await submitComplaint({
      ...input,
      classification: { ...input.classification, features: { ...full, blocked: "insult" } },
    });
    expect(res).toEqual({ status: "blocked", reason: "insult" });
    expect(create.createComplaint).not.toHaveBeenCalled();
  });

  it("без события публикует сигналом, а не делом", async () => {
    recent.counts = { hour: 0, day: 0 };
    const res = await submitComplaint({
      ...input,
      classification: { ...input.classification, features: { ...full, hasEvent: false } },
    });
    expect(res.status).toBe("published");
    expect(create.createComplaint).toHaveBeenCalledWith(expect.objectContaining({ kind: "signal" }));
  });

  it("без компании не публикует: просит назвать компанию", async () => {
    recent.counts = { hour: 0, day: 0 };
    create.createComplaint.mockClear();
    const res = await submitComplaint({
      ...input,
      companyChosen: false,
      classification: { ...input.classification, features: { ...full, hasCompany: false } },
    });
    expect(res).toEqual({ status: "need", missing: "company" });
    expect(create.createComplaint).not.toHaveBeenCalled();
  });
});

describe("analyzeComplaint: «спасибо», которое не благодарность", () => {
  const thanks: ComplaintFeatures = { ...full, gratitude: true, hasWho: false };

  it("текст со скриншота («Спасибо, вы прошли идентификацию») — не благодарность", async () => {
    classified.features = { ...thanks };
    const r = await analyzeComplaint({
      text: "Спасибо\nВы успешно прошли идентификацию\nИдентификацию проходит третье лицо",
      catalog,
      useLlm: true,
      fromImage: true,
    });
    expect(r.classification.features?.gratitude).toBe(false);
    expect(r.decision).toEqual({ status: "ready", kind: "case" });
  });

  it("автор сказал, чего хочет от компании, — это проблема", async () => {
    classified.features = { ...thanks };
    const r = await analyzeComplaint({ text: "Спасибо за ничего", catalog, useLlm: true, ask: "вернуть деньги" });
    expect(r.classification.features?.gratitude).toBe(false);
  });

  it("«отказывается помочь» рядом со «спасибо» — проблема", async () => {
    classified.features = { ...thanks };
    const r = await analyzeComplaint({
      text: "Спасибо, конечно, но поддержка отказывается помочь и никто не помог",
      catalog,
      useLlm: true,
    });
    expect(r.classification.features?.gratitude).toBe(false);
  });

  it("настоящая благодарность остаётся благодарностью", async () => {
    classified.features = { ...thanks, hasWho: true };
    const r = await analyzeComplaint({
      text: "Спасибо оператору Hamkorbank, быстро разблокировали карту",
      catalog,
      useLlm: true,
    });
    expect(r.classification.features?.gratitude).toBe(true);
    expect(r.decision).toEqual({ status: "ready", kind: "thanks" });
  });
});
