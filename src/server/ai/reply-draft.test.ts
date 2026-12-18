import { describe, expect, it } from "vitest";
import { fillTemplate, templateReplyDraft, type ReplyDraftInput } from "./reply-draft";

const base: ReplyDraftInput = {
  lang: "ru",
  companyName: "N12",
  complaintNumber: 42,
  body: "Перенесли мероприятие и не вернули деньги",
  transcript: null,
  topic: "Возврат денег",
  toneOfVoice: null,
  templates: [],
  thread: [],
};

describe("templateReplyDraft", () => {
  it("falls back to a polite generic reply in the complaint language", () => {
    expect(templateReplyDraft(base)).toContain("жалобу №42");
    expect(templateReplyDraft(base)).toContain("команда N12");
    expect(templateReplyDraft({ ...base, lang: "uz" })).toContain("№42 shikoyatingizni");
  });

  it("prefers the company template matching the topic, then the first one", () => {
    const templates = [
      { title: "Общий", body: "Общий ответ на №{number}" },
      { title: "Возврат денег", body: "{company} вернёт деньги по №{number}" },
    ];
    expect(templateReplyDraft({ ...base, templates })).toBe("N12 вернёт деньги по №42");
    expect(templateReplyDraft({ ...base, topic: "Сбой", templates })).toBe("Общий ответ на №42");
  });

  it("fills every placeholder occurrence", () => {
    expect(fillTemplate("{company} {company} #{number}", base)).toBe("N12 N12 #42");
  });
});
