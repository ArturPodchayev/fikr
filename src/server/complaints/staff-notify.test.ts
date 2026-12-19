import { describe, expect, it, vi } from "vitest";

/** Карточка уведомления сотруднику: таймер, тема и текст уже без ПДн. */

vi.mock("@/server/db", () => ({ getDb: () => ({}), schema: {} }));
vi.mock("@/server/notify/telegram", () => ({ getTelegramApi: () => null }));
vi.mock("./staff-members", () => ({ staffRecipients: vi.fn(async () => []) }));

const { renderStaffAlert, staffAlertKeyboard } = await import("./staff-notify");
const { botT } = await import("@/server/bot/i18n");

const created = new Date("2026-12-20T09:00:00Z");
const now = new Date("2026-12-20T11:15:00Z");
const alert = {
  complaintId: "3f2b8c1e-9a4d-4e6f-8b1a-2c3d4e5f6a7b",
  number: 21,
  companyName: "TBC Bank",
  topic: "Карта заблокирована",
  urgency: "high" as const,
  excerpt: "Списали 500 000 с карты 8600 •••• •••• 1234",
  createdAt: created,
};

describe("new review alert for company staff", () => {
  it.each(["ru", "uz"] as const)("shows company, topic and how long the client waits (%s)", (lang) => {
    const card = renderStaffAlert(botT(lang), alert, now);
    expect(card).toContain("#21");
    expect(card).toContain("TBC Bank");
    expect(card).toContain("Карта заблокирована");
    expect(card).toContain("500 000");
    // Таймер: 2 часа 15 минут ожидания, на языке сотрудника.
    expect(card).toContain(lang === "ru" ? "2 ч 15 мин" : "2 soat 15 daq");
  });

  it("offers answering right here, in the staff member's language", () => {
    const kb = staffAlertKeyboard(botT("uz"), alert.complaintId, alert.number, "uz");
    const labels = kb.inline_keyboard.flat().map((b) => b.text);
    expect(labels).toContain(botT("uz")("btn.staffReply"));
    expect(labels).toContain(botT("uz")("btn.staffAiDraft"));
  });
});
