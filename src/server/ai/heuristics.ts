import type { RiskFlags } from "@/server/db/schema";
import { findCompanyMentions, normalize, type Catalog } from "@/server/companies/match";
import { heuristicAudience } from "./audience";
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

/** Благодарность: «спасибо», «rahmat». Жалоба со словом «спасибо» в конце сюда не попадает — есть PROBLEM. */
const GRATITUDE = /(спасибо|благодар|молодц|выручил|rahmat|tashakkur|minnatdor|qoyil)/u;
const PROBLEM =
  /(не работает|не пришл|не вернул|не могу|не может|не смог|не помог|не дают|не отвеча|отказ|ошибк|списал|обман|жалоб|проблем|ishlamayapti|kelmadi|qaytarmadi|yordam berma|javob berma|rad et|muammo|xato|shikoyat)/u;

/** В тексте есть признаки проблемы: «спасибо» в таком тексте — не благодарность. */
export function mentionsProblem(text: string): boolean {
  return PROBLEM.test(normalize(text));
}

/** Назван кто помог: имя сотрудника, отделение, служба поддержки, конкретный человек. */
const WHO_HELPED =
  /(сотрудни|оператор|менеджер|кассир|консультант|поддержк|специалист|девушк|парен|отделени|филиал|офис(?!\p{L})|команд|xodim|operator|menejer|kassir|mutaxassis|qo'llab|bo'lim|filial|ofis(?!\p{L})|jamoa)/u;

export function looksLikeGratitude(text: string): boolean {
  const t = normalize(text);
  return GRATITUDE.test(t) && !mentionsProblem(t);
}

export function mentionsWhoHelped(text: string): boolean {
  return WHO_HELPED.test(normalize(text));
}

const DAY_MS = 24 * 60 * 60_000;

/** Сегодняшняя дата в Ташкенте (UTC+5, без перехода на летнее время), YYYY-MM-DD. */
export function tashkentToday(now: Date = new Date()): string {
  return new Date(now.getTime() + 5 * 60 * 60_000).toISOString().slice(0, 10);
}

function shiftDays(isoDate: string, days: number): string {
  return new Date(Date.parse(`${isoDate}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Дата случившегося: «сегодня / bugun», «вчера / kecha», «позавчера», «12.12», «12.12.2026».
 * Будущие даты не принимаем: жалоба — о том, что уже произошло.
 */
export function parseIncidentDate(text: string, now: Date = new Date()): string | null {
  const t = normalize(text);
  const today = tashkentToday(now);
  if (/(позавчера|o'tgan kuni)/u.test(t)) return shiftDays(today, -2);
  if (/(вчера|kecha(?!\p{L}))/u.test(t)) return shiftDays(today, -1);
  if (/(сегодня|bugun)/u.test(t)) return today;

  const m = t.match(/(?<!\d)(\d{1,2})[./](\d{2})(?:[./](\d{2,4}))?(?!\d)/);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  let year = m[3] ? Number(m[3]) : Number(today.slice(0, 4));
  if (year < 100) year += 2000;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  let iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  // «25.12» в начале января — это прошлый год.
  if (!m[3] && iso > today) iso = `${year - 1}${iso.slice(4)}`;
  return validIncidentDate(iso, now);
}

/** Модель могла вернуть «2026-13-40» или будущее — такое не показываем. */
export function validIncidentDate(value: string | null | undefined, now: Date = new Date()): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  // «2026-02-30» JS молча превращает в 2 марта, а Postgres отвергнет — проверяем туда-обратно.
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) return null;
  return value <= tashkentToday(now) ? value : null;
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
    incidentDate: parseIncidentDate(text),
    title: null,
    audience: heuristicAudience(text),
    // Без LLM признаки неизвестны, кроме благодарности: её ловим по словам,
    // чтобы «спасибо» не уходило в ленту проблем и в очередь кабинета.
    features: looksLikeGratitude(text)
      ? {
          hasCompany: Boolean(company),
          hasEvent: mentionsWhoHelped(text),
          hasWhen: false,
          hasAsk: false,
          personal: true,
          gratitude: true,
          hasWho: mentionsWhoHelped(text),
        }
      : null,
    source: "heuristic",
  };
}
