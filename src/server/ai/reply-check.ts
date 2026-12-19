import "server-only";
import { z } from "zod";
import { getLlm } from "@/server/llm";
import { tashkentToday } from "./heuristics";

/**
 * Детектор ответа компании: по делу или отписка. LLM отмечает четыре пункта,
 * вердикт выносит чистая функция replyVerdict — правила видны и тестируемы.
 */

export type ReplyVerdict = "substantive" | "clarification" | "formal" | "data_request";

export interface ReplyFeatures {
  /** Ответ про этот случай, а не общие слова. */
  onPoint: boolean;
  /** Названо конкретное действие (вернули, разблокировали, передали в отдел X). */
  hasAction: boolean;
  /** Назван срок. */
  hasDeadline: boolean;
  /** Сказано, что дальше делать клиенту или что будет дальше. */
  hasNextStep: boolean;
  /** Компания просит данные для разбора (номер операции, дату, скриншот). */
  asksForData: boolean;
  /**
   * Компания просит прислать в чат или мессенджер то, что присылать нельзя:
   * паспорт, номер карты, CVV, коды из SMS, пароли. Такой ответ «по делу» не бывает.
   */
  asksSensitiveData: boolean;
}

export interface ReplyCheck extends ReplyFeatures {
  verdict: ReplyVerdict;
  /** Обещанная дата, YYYY-MM-DD (Ташкент), или null. */
  promisedUntil: string | null;
  /** Одна простая фраза на языке жалобы: что это значит для клиента. */
  plainSummary: string;
  checkedAt: string;
  /** Компания оспорила метку (запись в moderation_log). */
  disputedAt?: string;
}

export function replyVerdict(f: ReplyFeatures): ReplyVerdict {
  // Просьба прислать паспорт, карту или код — отдельная метка и никогда не «по делу»:
  // так выглядит и небрежная поддержка, и мошенник под именем банка.
  if (f.asksSensitiveData) return "data_request";
  if (f.onPoint && (f.hasAction || f.hasDeadline)) return "substantive";
  if (f.asksForData) return "clarification";
  return "formal";
}

/**
 * Страховка от пропуска модели: прямая просьба прислать документ, карту или код.
 * Ловим «пришлите/отправьте … паспорт | карту | код | пароль» и «напишите в личку номер карты»;
 * «последние 4 цифры» и «номер обращения» — не ПДн, их не трогаем.
 */
const SENSITIVE_WHAT =
  /(паспорт|pasport|удостоверени|номер\s+карт|карт[ыуе]\s+номер|karta\s+(raqam|nomer)|cvv|cvc|пин[\s-]?код|pin[\s-]?kod|код\s+из\s+(смс|sms)|sms[\s-]?код|sms\s*kod|одноразов\p{L}*\s+код|пароль|parol|селфи|selfi|скан\s+(паспорт|документ))/iu;
const SENSITIVE_ASK =
  /(пришл[иё]те|отправьте|скиньте|напишите|укажите|сообщите|продиктуйте|предоставьте|направьте|yuboring|jo['‘’`]?nating|yozing|ayting|bering|ko['‘’`]?rsating)/iu;
/** Безопасные уточнения: «последние 4 цифры», «номер обращения» — не ПДн. */
const SAFE_PARTIAL = /(последни\p{L}*\s+(четыре|4)|oxirgi\s+(to['‘’`]?rt|4)|номер\s+обращен|ariza\s+raqam)/iu;
const ALWAYS_SENSITIVE = /(cvv|cvc|пин[\s-]?код|pin[\s-]?kod|паспорт|pasport|пароль|parol|код\s+из\s+(смс|sms)|sms[\s-]?код)/iu;

/**
 * Предупреждение «не присылайте пароли и коды» — наоборот, правильный ответ.
 * Снимаем только то предложение, где просьба отрицается: в остальных
 * предложениях запрос ПДн по-прежнему ловится.
 */
const NEGATED_ASK =
  /[^.!?;\n]*(?<!\p{L})(не|hech\s+kimga|hech\s+kimga\s+ham|hech\s+qachon)\s+(\p{L}+[\s,]+){0,2}(пришл|отправ|скидыва|скиньте|сообщ|говорите|диктуйте|называйте|указывайте|пишите|передавайте|yubor|ayt|yoz|bering|ko['‘’`]?rsat)\p{L}*[^.!?;\n]*/giu;

export function asksForSensitiveData(replyText: string): boolean {
  const t = replyText.toLowerCase().replace(NEGATED_ASK, " ");
  if (!SENSITIVE_WHAT.test(t) || !SENSITIVE_ASK.test(t)) return false;
  // «назовите последние 4 цифры карты» — допустимая проверка, а не запрос ПДн.
  return ALWAYS_SENSITIVE.test(t) || !SAFE_PARTIAL.test(t);
}

/** Чего не хватает ответу, чтобы считаться «по делу» (подсказка в кабинете). */
export function missingForSubstantive(f: ReplyFeatures): ("onPoint" | "actionOrDeadline")[] {
  const missing: ("onPoint" | "actionOrDeadline")[] = [];
  if (!f.onPoint) missing.push("onPoint");
  if (!f.hasAction && !f.hasDeadline) missing.push("actionOrDeadline");
  return missing;
}

/** Обещанный срок: настоящая дата не раньше сегодня и не дальше года. */
export function validPromiseDate(value: string | null | undefined, now: Date = new Date()): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) return null;
  const today = tashkentToday(now);
  const limit = new Date(`${today}T00:00:00Z`);
  limit.setUTCFullYear(limit.getUTCFullYear() + 1);
  return value >= today && value <= limit.toISOString().slice(0, 10) ? value : null;
}

const ReplyCheckSchema = z.object({
  on_point: z.boolean().describe("the reply addresses this specific case, not generic phrases"),
  has_action: z
    .boolean()
    .describe("names a concrete action taken or to be taken: refund, unblock, escalated to a named team"),
  has_deadline: z.boolean().describe("names a deadline or time frame"),
  has_next_step: z.boolean().describe("says what happens next or what the customer should do"),
  asks_for_data: z
    .boolean()
    .describe("asks the customer for data needed to investigate: transaction id, date, screenshot, contact"),
  asks_sensitive_data: z
    .boolean()
    .describe("asks the customer to send sensitive data into a chat or messenger: passport, full card number, CVV, PIN, SMS/one-time codes, passwords, selfie with documents"),
  promised_until: z
    .string()
    .nullable()
    .describe("date the company promised to resolve by, YYYY-MM-DD; resolve 'in 3 working days' from today; null if no promise"),
  plain_summary: z
    .string()
    .describe("one plain sentence for the customer: what this reply means for them, in the requested language, no jargon"),
});

const SYSTEM = `You check a company's public reply to a customer complaint on fikr.uz (Uzbekistan).
Be strict: "we apologize, your request has been forwarded to the relevant department" is NOT on point and has no concrete action.
A reply is on point only if it refers to the facts of this complaint.
plain_summary: one short sentence, second person ("you"), honest: if the reply promises nothing, say so.
asks_sensitive_data: true when the company asks the customer to send a passport, full card number, CVV/PIN, an SMS or one-time code, a password or a selfie with documents into this chat, a messenger or by mail. Asking for a transaction id, a date or a screenshot of an app screen is NOT sensitive.`;

export async function checkReply(input: {
  complaintText: string;
  replyText: string;
  lang: "uz" | "ru";
  now?: Date;
}): Promise<ReplyCheck | null> {
  const llm = getLlm();
  if (!llm) return null;
  try {
    const out = await llm.completeJson(ReplyCheckSchema, {
      tier: "fast",
      system: SYSTEM,
      maxTokens: 400,
      user: `Today in Tashkent: ${tashkentToday(input.now)}.\nLanguage for plain_summary: ${input.lang === "ru" ? "Russian" : "Uzbek (Latin)"}.\n\nComplaint:\n${input.complaintText.slice(0, 3000)}\n\nCompany reply:\n${input.replyText.slice(0, 3000)}`,
    });
    if (!out) return null;
    const features: ReplyFeatures = {
      onPoint: out.on_point,
      hasAction: out.has_action,
      hasDeadline: out.has_deadline,
      hasNextStep: out.has_next_step,
      asksForData: out.asks_for_data,
      // Эвристика страхует модель: прямую просьбу прислать паспорт или код не пропускаем.
      asksSensitiveData: out.asks_sensitive_data || asksForSensitiveData(input.replyText),
    };
    return {
      ...features,
      verdict: replyVerdict(features),
      promisedUntil: validPromiseDate(out.promised_until, input.now),
      plainSummary: out.plain_summary.trim().slice(0, 300),
      checkedAt: (input.now ?? new Date()).toISOString(),
    };
  } catch (error) {
    console.error("[ai] reply check failed", error);
    return null;
  }
}
