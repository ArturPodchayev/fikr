import "server-only";
import { z } from "zod";
import { getLlm } from "@/server/llm";
import { tashkentToday } from "./heuristics";

/**
 * Детектор ответа компании: по делу или отписка. LLM отмечает четыре пункта,
 * вердикт выносит чистая функция replyVerdict — правила видны и тестируемы.
 */

export type ReplyVerdict = "substantive" | "clarification" | "formal";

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
  if (f.onPoint && (f.hasAction || f.hasDeadline)) return "substantive";
  if (f.asksForData) return "clarification";
  return "formal";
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
plain_summary: one short sentence, second person ("you"), honest: if the reply promises nothing, say so.`;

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
