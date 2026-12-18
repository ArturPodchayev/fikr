import type { RiskFlags } from "@/server/db/schema";

export type Urgency = "low" | "normal" | "high" | "critical";

export interface Classification {
  companySlug: string | null;
  /** 0..1 — насколько уверенно определена компания */
  companyConfidence: number;
  /** Другие подходящие компании (для быстрого выбора). */
  candidateSlugs: string[];
  topicSlug: string;
  amountUzs: number | null;
  urgency: Urgency;
  riskFlags: Required<Omit<RiskFlags, "amountUzs">>;
  /** Дата случившегося, YYYY-MM-DD (Ташкент), если названа или ясна из текста */
  incidentDate?: string | null;
  /** Короткий заголовок на языке жалобы */
  title: string | null;
  source: "llm" | "heuristic";
}

/** Ниже — просим пользователя выбрать компанию самому. */
export const COMPANY_CONFIDENCE_THRESHOLD = 0.6;
