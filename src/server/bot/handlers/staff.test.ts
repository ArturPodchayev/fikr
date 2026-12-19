import { describe, expect, it, vi } from "vitest";
import type { ReplyCheck } from "@/server/ai/reply-check";

const formal: ReplyCheck = {
  onPoint: false,
  hasAction: false,
  hasDeadline: false,
  hasNextStep: false,
  asksForData: false,
  asksSensitiveData: false,
  verdict: "formal",
  promisedUntil: null,
  plainSummary: "",
  checkedAt: "2026-12-19T00:00:00Z",
};
const draft = {
  id: "d1",
  complaintId: "c1",
  memberId: "m1",
  body: "Извините",
  check: formal,
  fromAi: true,
  chatId: 7,
  cardMessageId: 50,
  promptMessageId: null,
  sentAt: null,
  createdAt: new Date(),
};
const ok = { ok: true, draft, number: 21, complaintBody: "...", complaintLang: "ru", companyId: "co1" };

const service = vi.hoisted(() => ({
  sendStaffDraft: vi.fn(),
  staffDraftFor: vi.fn(),
  reviseStaffDraft: vi.fn(),
  setDraftMessages: vi.fn(async () => undefined),
  staffDraftIdByReply: vi.fn(),
}));
vi.mock("@/server/complaints/staff-reply", async () => {
  const real = await vi.importActual<typeof import("@/server/complaints/staff-reply")>("@/server/complaints/staff-reply");
  return { ...real, ...service };
});

const { onStaffEdit, onStaffSend, onStaffText } = await import("./staff");
const { botT } = await import("../i18n");

function makeCtx() {
  const texts: string[] = [];
  const ctx = {
    from: { id: 7 },
    chat: { id: 7 },
    t: botT("ru"),
    answerCallbackQuery: vi.fn(async () => true),
    editMessageReplyMarkup: vi.fn(async () => true),
    api: { editMessageReplyMarkup: vi.fn(async () => true) },
    reply: vi.fn(async (text: string) => {
      texts.push(text);
      return { message_id: 100 + texts.length };
    }),
  };
  return { ctx, texts };
}

describe("staff reply from Telegram", () => {
  it("«Отправить» publishes; strangers and repeats are refused", async () => {
    const { ctx, texts } = makeCtx();
    service.sendStaffDraft.mockResolvedValueOnce(ok);
    await onStaffSend(ctx as never, "d1");
    expect(service.sendStaffDraft).toHaveBeenCalledWith("d1", 7);
    expect(texts.at(-1)).toContain("#21");

    service.sendStaffDraft.mockResolvedValueOnce({ ok: false, reason: "forbidden" });
    await onStaffSend(ctx as never, "d1");
    expect(texts.at(-1)).toBe(botT("ru")("staff.forbidden"));

    service.sendStaffDraft.mockResolvedValueOnce({ ok: false, reason: "sent" });
    await onStaffSend(ctx as never, "d1");
    expect(texts.at(-1)).toBe(botT("ru")("staff.alreadySent"));
  });

  it("«Править» asks for text as a reply and remembers the prompt", async () => {
    const { ctx } = makeCtx();
    service.staffDraftFor.mockResolvedValueOnce(ok);
    await onStaffEdit(ctx as never, "d1");
    expect(service.setDraftMessages).toHaveBeenCalledWith("d1", { promptMessageId: 101 });
  });

  it("own text is checked and shown with the checklist before sending", async () => {
    const { ctx, texts } = makeCtx();
    const good: ReplyCheck = { ...formal, onPoint: true, hasAction: true, verdict: "substantive" };
    service.reviseStaffDraft.mockResolvedValueOnce({ ...ok, check: good, draft: { ...draft, body: "Вернём 500 000 до 22 декабря", fromAi: false } });
    await onStaffText(ctx as never, "d1", "Вернём 500 000 до 22 декабря");
    const card = texts.at(-1)!;
    expect(card).toContain("Вернём 500 000");
    expect(card).toContain("✅ По делу");
    expect(card).toContain("✓ Названо действие");
    expect(ctx.api.editMessageReplyMarkup).toHaveBeenCalledWith(7, 50);
    expect(service.setDraftMessages).toHaveBeenCalledWith("d1", { cardMessageId: 101 });
  });

  it("formal draft card lists what is missing", async () => {
    const { renderStaffCard } = await import("@/server/complaints/staff-reply");
    const card = renderStaffCard(botT("ru"), { number: 21, text: "Извините", fromAi: true, check: formal });
    expect(card).toContain("⚠️ Похоже на отписку");
    expect(card).toContain("→ Назовите действие");
  });

  it("too short text is not checked", async () => {
    const { ctx, texts } = makeCtx();
    await onStaffText(ctx as never, "d1", "ок");
    expect(service.reviseStaffDraft).not.toHaveBeenCalled();
    expect(texts.at(-1)).toBe(botT("ru")("staff.tooShort"));
  });
});
