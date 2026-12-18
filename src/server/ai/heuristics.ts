import type { RiskFlags } from "@/server/db/schema";
import { findCompanyMentions, normalize, type Catalog } from "@/server/companies/match";
import type { Classification } from "./types";

/**
 * Детерминированный разбор жалобы: работает без LLM (нет ключа, ошибка API)
 * и даёт подсказки модели.
 */

const MULTIPLIERS: [RegExp, number][] = [
  [/^(млрд|mlrd|milliard)/, 1_000_000_000],
  [/^(млн|mln|million|миллион)/, 1_000_000],
  [/^(тыс|ming|k$)/, 1_000],
];

const CURRENCY = /^(сум|сўм|so'm|som|sum|uzs)/;

/** Сумма в сумах: «1 500 000 сум», «1,5 млн», «2 mln so'm», «500 ming». Берём максимальную. */
export function parseAmountUzs(text: string): number | null {
  const t = normalize(text);
  const re = /(\d{1,3}(?:[ \u00a0]\d{3})+|\d+(?:[.,]\d+)?)\s*([\p{L}']*)/gu;
  let best: number | null = null;

  for (const m of t.matchAll(re)) {
    const raw = m[1].replace(/[ \u00a0]/g, "");
    let value = Number(raw.replace(",", "."));
    if (!Number.isFinite(value)) continue;
    const unit = m[2] ?? "";
    // Число после единицы: «1,5 млн сум» — множитель; «500 ming so'm» — тоже.
    const multiplier = MULTIPLIERS.find(([re]) => re.test(unit))?.[1];
    const tail = t.slice((m.index ?? 0) + m[0].length).trimStart();
    const isMoney =
      multiplier !== undefined || CURRENCY.test(unit) || CURRENCY.test(tail);
    if (!isMoney) continue;
    if (multiplier) value *= multiplier;
    if (value < 1000) continue; // «5 сум» — скорее опечатка, а не сумма жалобы
    best = Math.max(best ?? 0, Math.round(value));
  }
  return best;
}

const FRAUD = /(мошенн|обман|развел|развод|украл|похитил|firibgar|aldab|aldash|o'g'irla|звонил.*(банк|служб)|kod.*so'ra|sms.*kod)/u;
const REGULATOR = /(цб(?!\p{L})|центробанк|центральн\p{L}* банк|markaziy bank|регулятор|суд(?!\p{L})|sudga|прокурат|prokuratura|омбудсм)/u;
const CHURN = /(ухожу|уйду|закрою (сч|карт)|перейду в|больше не буду|boshqa bankka|ketaman|yopaman|hisobni yop)/u;
const URGENT = /(срочно|заблокир|все деньги|последние деньги|tezda|shoshilinch|bloklandi|blokladi)/u;

export function detectRiskFlags(text: string): Required<Omit<RiskFlags, "amountUzs">> {
  const t = normalize(text);
  return { fraud: FRAUD.test(t), regulator: REGULATOR.test(t), churn: CHURN.test(t) };
}

export function heuristicClassification(text: string, catalog: Catalog): Classification {
  const mentions = findCompanyMentions(text, catalog);
  const flags = detectRiskFlags(text);
  const amountUzs = parseAmountUzs(text);
  const t = normalize(text);

  let urgency: Classification["urgency"] = "normal";
  if (flags.fraud || (amountUzs ?? 0) >= 10_000_000) urgency = "critical";
  else if (URGENT.test(t) || (amountUzs ?? 0) >= 1_000_000) urgency = "high";

  const company = mentions[0]?.company ?? null;
  return {
    companySlug: company?.slug ?? null,
    // Одно совпадение — уверенно; несколько — пусть пользователь выберет.
    companyConfidence: mentions.length === 1 ? 0.8 : mentions.length > 1 ? 0.4 : 0,
    candidateSlugs: mentions.map((m) => m.company.slug),
    topicSlug: flags.fraud ? "fraud" : "other",
    amountUzs,
    urgency,
    riskFlags: flags,
    title: null,
    source: "heuristic",
  };
}
