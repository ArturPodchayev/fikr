import "server-only";
import { z } from "zod";
import { getLlm } from "@/server/llm";
import { maskPii } from "@/server/moderation/pii";
import { parseIncidentDate, tashkentToday, validIncidentDate } from "./heuristics";

/**
 * Ответ автора на «когда это было и чего вы хотите?» — не дописываем в текст жалобы,
 * а раскладываем по полям: дата случившегося и просьба к компании.
 */
export interface WhenAsk {
  incidentDate: string | null;
  ask: string | null;
}

const MAX_ASK = 300;

const Schema = z.object({
  incident_date: z
    .string()
    .nullable()
    .describe("date when it happened, YYYY-MM-DD, resolved against today; null if not said"),
  ask: z
    .string()
    .nullable()
    .describe("what the customer wants from the company, short, same language, no personal data; null if not said"),
});

/** Без LLM: дата — по словам «вчера / 16 декабря», просьба — остальной ответ. */
export function heuristicWhenAsk(answer: string, now: Date = new Date()): WhenAsk {
  const text = maskPii(answer).text.trim();
  const incidentDate = parseIncidentDate(text, now);
  // Ответ из одной даты («вчера», «16.12») — просьбы в нём нет.
  const words = text.split(/\s+/).filter(Boolean).length;
  const ask = incidentDate && words <= 3 ? null : text.slice(0, MAX_ASK) || null;
  return { incidentDate, ask };
}

export async function extractWhenAsk(
  answer: string,
  opts: { useLlm?: boolean; now?: Date } = {},
): Promise<WhenAsk> {
  const fallback = heuristicWhenAsk(answer, opts.now);
  const llm = opts.useLlm === false ? null : getLlm();
  if (!llm) return fallback;
  try {
    const out = await llm.completeJson(Schema, {
      tier: "fast",
      system:
        "A customer answered the question 'When did it happen and what do you want from the company?'. Extract both. Never invent: null if not said. Never return a future date.",
      maxTokens: 200,
      user: `Today in Tashkent: ${tashkentToday(opts.now)}.\n\nAnswer:\n${maskPii(answer).text}`,
    });
    if (!out) return fallback;
    const ask = out.ask ? maskPii(out.ask).text.trim().slice(0, MAX_ASK) : null;
    return {
      incidentDate: validIncidentDate(out.incident_date, opts.now) ?? fallback.incidentDate,
      ask: ask || (out.incident_date ? null : fallback.ask),
    };
  } catch (error) {
    console.error("[ai] when/ask extraction failed", error);
    return fallback;
  }
}
