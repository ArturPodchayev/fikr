import "server-only";
import { getLlm } from "@/server/llm";

/**
 * AI-черновик ответа компании на жалобу. Черновик — только подсказка:
 * сотрудник правит его в кабинете и сам решает, отправлять ли.
 * Без LLM или при отказе модели — шаблон компании или вежливый общий шаблон.
 */

export interface ReplyTemplate {
  title: string;
  body: string;
}

export interface ReplyDraftInput {
  lang: "uz" | "ru";
  companyName: string;
  complaintNumber: number;
  /** Текст жалобы (уже с маской ПДн) */
  body: string;
  transcript: string | null;
  topic: string | null;
  toneOfVoice: string | null;
  templates: ReplyTemplate[];
  /** Предыдущая переписка, старые сначала. */
  thread: { from: "user" | "company" | "system"; body: string }[];
}

/** Подстановка {number} и {company} в шаблоны компании. */
export function fillTemplate(text: string, input: Pick<ReplyDraftInput, "complaintNumber" | "companyName">): string {
  return text.replaceAll("{number}", String(input.complaintNumber)).replaceAll("{company}", input.companyName);
}

/**
 * Фолбэк без LLM: шаблон компании, чьё название упоминает тему жалобы,
 * иначе первый шаблон компании, иначе общий вежливый ответ.
 */
export function templateReplyDraft(input: ReplyDraftInput): string {
  const topic = input.topic?.toLowerCase();
  const template =
    (topic && input.templates.find((t) => t.title.toLowerCase().includes(topic))) || input.templates[0];
  if (template) return fillTemplate(template.body, input);

  if (input.lang === "ru") {
    return [
      "Здравствуйте!",
      "",
      `Спасибо, что написали нам, и извините за доставленные неудобства. Мы получили вашу жалобу №${input.complaintNumber} и уже разбираемся в ситуации.`,
      "",
      "Чтобы решить вопрос быстрее, напишите, пожалуйста, в личные сообщения детали (дату, номер заявки или операции) — без номеров карт и паролей.",
      "",
      `Вернёмся с ответом в течение рабочего дня.`,
      `С уважением, команда ${input.companyName}`,
    ].join("\n");
  }
  return [
    "Assalomu alaykum!",
    "",
    `Bizga yozganingiz uchun rahmat va noqulaylik uchun uzr so'raymiz. №${input.complaintNumber} shikoyatingizni oldik va vaziyatni o'rganmoqdamiz.`,
    "",
    "Masalani tezroq hal qilish uchun, iltimos, tafsilotlarni (sana, ariza yoki operatsiya raqami) shaxsiy xabarda yozing — karta raqami va parollarsiz.",
    "",
    "Ish kuni davomida javob beramiz.",
    `Hurmat bilan, ${input.companyName} jamoasi`,
  ].join("\n");
}

const SYSTEM = `You draft a reply from a company's customer support to a public customer complaint on fikr.uz, an independent complaints platform in Uzbekistan.
Write only in the requested language (Uzbek in Latin script with ASCII apostrophes, or Russian). 60-160 words, plain text, no markdown.
Follow the company's tone of voice if given. Use the company's templates only as style and policy reference.
Structure: greet; acknowledge the specific problem in the customer's own facts; apologize where appropriate; say concretely what happens next; if details are needed, ask the customer to send them privately (never card numbers, passwords or SMS codes); sign as the company.
Never invent facts, refunds, amounts, deadlines, policies or promises that are not in the input — if something is unknown, say the team will check it. Masked data (****) stays masked.
Output only the reply text.`;

export async function generateReplyDraft(input: ReplyDraftInput): Promise<{ text: string; source: "llm" | "template" }> {
  const template = templateReplyDraft(input);
  const llm = getLlm();
  if (!llm) return { text: template, source: "template" };

  const text = await llm.completeText({
    tier: "writer",
    lang: input.lang,
    system: SYSTEM,
    user: JSON.stringify({
      language: input.lang === "ru" ? "Russian" : "Uzbek (Latin)",
      company: input.companyName,
      complaint_number: input.complaintNumber,
      topic: input.topic,
      complaint_text: input.body,
      voice_transcript: input.transcript,
      previous_messages: input.thread.slice(-6),
      tone_of_voice: input.toneOfVoice,
      company_templates: input.templates.slice(0, 5).map((t) => ({ title: t.title, body: fillTemplate(t.body, input) })),
    }),
    maxTokens: 1500,
  });
  const trimmed = text?.trim();
  return trimmed ? { text: trimmed, source: "llm" } : { text: template, source: "template" };
}
