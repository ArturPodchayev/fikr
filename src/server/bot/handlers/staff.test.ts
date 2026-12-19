import { describe, expect, it, vi } from "vitest";
import type { ReplyCheck } from "@/server/ai/reply-check";

/**
 * Ответ компании прямо из Telegram: уведомление → [Ответить] или [AI-черновик]
 * → чек-лист отписок → [Отправить]. Публикуется только то, что сотрудник видел.
 */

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
const substantive: ReplyCheck = { ...formal, onPoint: true, hasAction: true, verdict: "substantive" };
const draft = {
  id: "d1",
  complaintId: "11111111-1111-4111-8111-111111111111",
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
const ok = { ok: true, draft, number: 21, complaintBody: "...", complaintLang: "ru", companyId: "co1", lang: "ru" };
const target = { member: { id: "m1", companyId: "co1", chatId: 7, lang: "ru", notifyOff: false }, number: 21, complaintBody: "...", complaintLang: "ru" };

const service = vi.hoisted(() => ({
  sendStaffDraft: vi.fn(),
  staffDraftFor: vi.fn(),
  reviseStaffDraft: vi.fn(),
  cancelStaffDraft: vi.fn(),
  staffTargetFor: vi.fn(),
  startAiDraft: vi.fn(),
  startOwnDraft: vi.fn(),
  setDraftMessages: vi.fn(async () => undefined),
  staffDraftIdByReply: vi.fn(),
}));
vi.mock("@/server/complaints/staff-reply", async () => {
  const real = await vi.importActual<typeof import("@/server/complaints/staff-reply")>("@/server/complaints/staff-reply");
  return { ...real, ...service };
});
const members = vi.hoisted(() => ({
  staffMemberByTelegram: vi.fn(),
  setStaffNotify: vi.fn(async () => undefined),
}));
vi.mock("@/server/complaints/staff-members", () => members);
vi.mock("@/server/analytics", () => ({ track: vi.fn(async () => undefined) }));
vi.mock("@/server/stt", () => ({ getSpeechToText: () => null }));
// Фон вне запроса Next выполняется сразу — в тесте просто вызываем задачу.
vi.mock("../background", () => ({ runInBackground: async (_c: unknown, _l: string, task: () => Promise<void>) => task() }));

const {
  awaitedComplaintId,
  onNotifyCommand,
  onStaffAiDraft,
  onStaffCancel,
  onStaffEdit,
  onStaffReply,
  onStaffSend,
  onStaffText,
} = await import("./staff");
const { botT } = await import("../i18n");

type Reply = { text: string; markup: Record<string, unknown> | undefined };

function makeCtx() {
  const replies: Reply[] = [];
  const edits: string[] = [];
  const ctx = {
    from: { id: 7 },
    chat: { id: 7 },
    lang: "ru" as const,
    t: botT("ru"),
    session: {} as Record<string, unknown>,
    answerCallbackQuery: vi.fn(async () => true),
    editMessageReplyMarkup: vi.fn(async () => true),
    api: {
      editMessageReplyMarkup: vi.fn(async () => true),
      editMessageText: vi.fn(async (_c: number, _m: number, text: string) => void edits.push(text)),
      sendChatAction: vi.fn(async () => true),
    },
    reply: vi.fn(async (text: string, extra?: { reply_markup?: unknown }) => {
      replies.push({ text, markup: extra?.reply_markup as Record<string, unknown> | undefined });
      return { chat: { id: 7 }, message_id: 100 + replies.length };
    }),
  };
  return { ctx, replies, edits };
}

function buttons(markup: Record<string, unknown> | undefined): string[] {
  const rows = markup?.inline_keyboard as { text: string }[][] | undefined;
  return (rows ?? []).flat().map((b) => b.text);
}

describe("staff reply from Telegram", () => {
  it("«Ответить» waits for the employee's text or voice", async () => {
    const { ctx, replies } = makeCtx();
    service.staffTargetFor.mockResolvedValueOnce(target);
    await onStaffReply(ctx as never, draft.complaintId);
    expect(replies.at(-1)!.text).toContain("#21");
    expect(awaitedComplaintId(ctx as never)).toBe(draft.complaintId);
  });

  it("a stranger gets nothing to answer", async () => {
    const { ctx, replies } = makeCtx();
    service.staffTargetFor.mockResolvedValueOnce({ ok: false, reason: "forbidden" });
    await onStaffReply(ctx as never, draft.complaintId);
    expect(replies.at(-1)!.text).toBe(botT("ru")("staff.forbidden"));
    expect(ctx.session.staffReplyTo).toBeUndefined();
  });

  it("own text goes through the checklist and only then can be sent", async () => {
    const { ctx, edits } = makeCtx();
    ctx.session.staffReplyTo = { complaintId: draft.complaintId, at: Date.now() };
    service.startOwnDraft.mockResolvedValueOnce({
      ok: true,
      draftId: "d1",
      number: 21,
      text: "Вернём 500 000 до 22 декабря",
      fromAi: false,
      check: substantive,
      lang: "ru",
    });
    await onStaffText(ctx as never, "Вернём 500 000 до 22 декабря");
    const card = edits.at(-1)!;
    expect(card).toContain("Вернём 500 000");
    expect(card).toContain("✅ По делу");
    expect(card).toContain("✓ Названо действие");
    // Ожидание снято: следующее сообщение сотрудника — снова обычное.
    expect(ctx.session.staffReplyTo).toBeUndefined();
  });

  it("the AI draft comes with the same checklist and a Cancel button", async () => {
    const { ctx, replies, edits } = makeCtx();
    service.startAiDraft.mockResolvedValueOnce({
      ok: true,
      draftId: "d1",
      number: 21,
      text: "Передали в отдел, вернём до пятницы",
      fromAi: true,
      check: substantive,
      lang: "ru",
    });
    await onStaffAiDraft(ctx as never, draft.complaintId);
    expect(replies[0]!.text).toBe(botT("ru")("staff.alert.drafting"));
    expect(edits.at(-1)).toContain("Передали в отдел");
    expect(service.setDraftMessages).toHaveBeenCalledWith("d1", { cardMessageId: 101 });
  });

  it("no LLM: says so instead of publishing something unseen", async () => {
    const { ctx, edits } = makeCtx();
    service.startAiDraft.mockResolvedValueOnce({ ok: false, reason: "no_draft" });
    await onStaffAiDraft(ctx as never, draft.complaintId);
    expect(edits.at(-1)).toBe(botT("ru")("staff.alert.noDraft"));
  });

  it("«Отправить» publishes; strangers and repeats are refused", async () => {
    const { ctx, replies } = makeCtx();
    service.sendStaffDraft.mockResolvedValueOnce(ok);
    await onStaffSend(ctx as never, "d1");
    expect(service.sendStaffDraft).toHaveBeenCalledWith("d1", 7);
    expect(replies.at(-1)!.text).toContain("#21");

    service.sendStaffDraft.mockResolvedValueOnce({ ok: false, reason: "forbidden" });
    await onStaffSend(ctx as never, "d1");
    expect(replies.at(-1)!.text).toBe(botT("ru")("staff.forbidden"));

    service.sendStaffDraft.mockResolvedValueOnce({ ok: false, reason: "sent" });
    await onStaffSend(ctx as never, "d1");
    expect(replies.at(-1)!.text).toBe(botT("ru")("staff.alreadySent"));
  });

  it("«Отмена» drops the draft and stops waiting", async () => {
    const { ctx, replies } = makeCtx();
    ctx.session.staffReplyTo = { complaintId: draft.complaintId, at: Date.now() };
    service.cancelStaffDraft.mockResolvedValueOnce(ok);
    await onStaffCancel(ctx as never, "d1");
    expect(replies.at(-1)!.text).toBe(botT("ru")("staff.alert.cancelled"));
    expect(ctx.session.staffReplyTo).toBeUndefined();
  });

  it("«Изменить» asks for the text and waits for it as a plain message too", async () => {
    const { ctx } = makeCtx();
    service.staffDraftFor.mockResolvedValueOnce(ok);
    await onStaffEdit(ctx as never, "d1");
    expect(service.setDraftMessages).toHaveBeenCalledWith("d1", { promptMessageId: 101 });
    expect(awaitedComplaintId(ctx as never)).toBe(draft.complaintId);
  });

  it("formal draft card lists what is missing", async () => {
    const { renderStaffCard } = await import("@/server/complaints/staff-reply");
    const card = renderStaffCard(botT("ru"), { number: 21, text: "Извините", fromAi: true, check: formal });
    expect(card).toContain("⚠️ Похоже на отписку");
    expect(card).toContain("→ Назовите действие");
  });

  it("too short text is not checked", async () => {
    const { ctx, replies } = makeCtx();
    ctx.session.staffReplyTo = { complaintId: draft.complaintId, at: Date.now() };
    await onStaffText(ctx as never, "ок");
    expect(service.startOwnDraft).not.toHaveBeenCalled();
    expect(replies.at(-1)!.text).toBe(botT("ru")("staff.tooShort"));
  });

  it("a stale wait does not swallow the next message", () => {
    const { ctx } = makeCtx();
    ctx.session.staffReplyTo = { complaintId: draft.complaintId, at: Date.now() - 31 * 60_000 };
    expect(awaitedComplaintId(ctx as never)).toBeNull();
    expect(ctx.session.staffReplyTo).toBeUndefined();
  });

  it("/notify off turns the alerts off, /notify shows the state with a switch", async () => {
    const { ctx, replies } = makeCtx();
    members.staffMemberByTelegram.mockResolvedValue({ id: "m1", companyId: "co1", chatId: 7, lang: "ru", notifyOff: false });
    await onNotifyCommand(ctx as never, "off");
    expect(members.setStaffNotify).toHaveBeenCalledWith("m1", false);
    expect(replies.at(-1)!.text).toBe(botT("ru")("staff.notify.off"));

    await onNotifyCommand(ctx as never, "");
    expect(replies.at(-1)!.text).toContain("включены");
    expect(buttons(replies.at(-1)!.markup)).toEqual([botT("ru")("btn.notifyOff")]);
  });

  it("/notify from someone who is not staff says so", async () => {
    const { ctx, replies } = makeCtx();
    members.staffMemberByTelegram.mockResolvedValueOnce(null);
    await onNotifyCommand(ctx as never, "off");
    expect(replies.at(-1)!.text).toBe(botT("ru")("staff.notify.notStaff"));
  });
});
