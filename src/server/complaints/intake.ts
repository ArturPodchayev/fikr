import "server-only";
import { classifyComplaint } from "@/server/ai/classify";
import { mentionsProblem } from "@/server/ai/heuristics";
import {
  blockReason,
  decideKind,
  publishDecision,
  type BlockReason,
  type ComplaintFeatures,
  type ComplaintKind,
  type MissingPart,
} from "@/server/ai/complaint-kind";
import type { Classification } from "@/server/ai/types";
import { COMPANY_CONFIDENCE_THRESHOLD } from "@/server/ai/types";
import { complaintLimitHit, type ComplaintLimit } from "@/server/bot/limits";
import type { Catalog } from "@/server/companies/catalog";
import { maskPii } from "@/server/moderation/pii";
import { createComplaint, type CreatedComplaint, type NewComplaintInput } from "./create";
import { countRecentComplaints } from "./queries";

/**
 * Общий приём отзыва для бота и сайта: маска ПДн → классификация → арбитр
 * (дело / сигнал / спасибо / чего не хватает / не публикуем) → createComplaint.
 * Второй реализации нет: бот и форма на сайте вызывают эти функции.
 */

export type IntakeDecision =
  | { status: "ready"; kind: ComplaintKind }
  | { status: "need"; missing: MissingPart }
  | { status: "blocked"; reason: BlockReason };

/**
 * Чистое решение по признакам. askedMissing — о чём уже спрашивали:
 * второй раз про тот же пункт не переспрашиваем, решаем как при публикации.
 */
export function decideIntake(
  features: ComplaintFeatures | null | undefined,
  opts: { companyKnown: boolean; text?: string; askedMissing?: MissingPart[] },
): IntakeDecision {
  // «Реклама» по тексту со скриншота не определяется — это может быть SMS банка.
  const blocked = blockReason(features, opts.companyKnown, opts.text);
  if (blocked) return { status: "blocked", reason: blocked };

  const decision = decideKind(features ? { ...features, hasCompany: true } : null);
  if ("kind" in decision) return { status: "ready", kind: decision.kind };
  if (!opts.askedMissing?.includes(decision.missing)) {
    return { status: "need", missing: decision.missing };
  }
  // Уже спрашивали: публикуем тем, чем получится. Без события — сигналом,
  // без компании — всё ещё нет: её надо назвать.
  const final = publishDecision(features, opts.companyKnown);
  if ("kind" in final) return { status: "ready", kind: final.kind };
  return final.refuse === "company"
    ? { status: "need", missing: "company" }
    : { status: "blocked", reason: final.refuse };
}

export interface AnalyzeInput {
  text: string;
  catalog: Catalog;
  useLlm: boolean;
  /** Компания, выбранная человеком: классификация её не перезаписывает. */
  companySlug?: string | null;
  companyPickedByUser?: boolean;
  ask?: string | null;
  incidentDate?: string | null;
  askedMissing?: MissingPart[];
  /** Текст прочитан со скриншота — «рекламу» по нему не определяем. */
  fromImage?: boolean;
}

export interface Analyzed {
  classification: Classification;
  companySlug: string | null;
  candidateSlugs: string[];
  decision: IntakeDecision;
}

/**
 * «Спасибо» — благодарность, только если её написал сам человек и в отзыве нет проблемы.
 * Текст со скриншота («Спасибо, вы прошли идентификацию») и ответ на «чего вы хотите»
 * (вернуть деньги, объяснить) говорят о проблеме, а не о помощи.
 */
function isRealGratitude(input: Pick<AnalyzeInput, "text" | "fromImage" | "ask">): boolean {
  return !input.fromImage && !input.ask && !mentionsProblem(input.text);
}

/** Разбор текста отзыва: к LLM уходит только замаскированный текст. */
export async function analyzeComplaint(input: AnalyzeInput): Promise<Analyzed> {
  const classification = await classifyComplaint(maskPii(input.text).text, input.catalog, {
    useLlm: input.useLlm,
  });
  if (input.incidentDate && !classification.incidentDate) classification.incidentDate = input.incidentDate;
  if (classification.features) {
    classification.features.hasWhen ||= Boolean(classification.incidentDate);
    classification.features.hasAsk ||= Boolean(input.ask);
    if (input.fromImage && classification.features.blocked === "ad") classification.features.blocked = null;
    if (classification.features.gratitude && !isRealGratitude(input)) {
      // Эвристика ставит признаки только ради благодарности: без неё — как раньше, «нет признаков».
      if (classification.source === "heuristic") classification.features = null;
      else classification.features.gratitude = false;
    }
  }

  const companySlug = input.companyPickedByUser
    ? (input.companySlug ?? null)
    : classification.companyConfidence >= COMPANY_CONFIDENCE_THRESHOLD
      ? classification.companySlug
      : (input.companySlug ?? null);

  return {
    classification,
    companySlug,
    candidateSlugs: classification.candidateSlugs,
    decision: decideIntake(classification.features, {
      companyKnown: Boolean(companySlug) || Boolean(classification.features?.hasCompany),
      text: input.text,
      askedMissing: input.askedMissing,
    }),
  };
}

export type SubmitResult =
  | { status: "published"; complaint: CreatedComplaint }
  | { status: "limit"; window: ComplaintLimit }
  // На публикации не хватать может только компании: остальное публикуется.
  | { status: "need"; missing: Extract<MissingPart, "company"> }
  | { status: "blocked"; reason: BlockReason };

/**
 * Публикация: лимиты на аккаунт, последняя проверка арбитра и запись в БД.
 * Один путь для бота и сайта — лимиты и правила не расходятся.
 */
export async function submitComplaint(
  input: Omit<NewComplaintInput, "kind"> & { companyChosen?: boolean },
): Promise<SubmitResult> {
  const hit = complaintLimitHit(await countRecentComplaints(input.authorId));
  if (hit) return { status: "limit", window: hit };

  const decision = publishDecision(input.classification.features, input.companyChosen ?? true);
  if ("refuse" in decision) {
    return decision.refuse === "company"
      ? { status: "need", missing: "company" }
      : { status: "blocked", reason: decision.refuse };
  }

  const complaint = await createComplaint({ ...input, kind: decision.kind });
  return { status: "published", complaint };
}
