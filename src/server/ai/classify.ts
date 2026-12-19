import "server-only";
import { z } from "zod";
import type { Catalog } from "@/server/companies/match";
import { getLlm } from "@/server/llm";
import { maskPii } from "@/server/moderation/pii";
import { AUDIENCE_RULES, heuristicAudience } from "./audience";
import { heuristicClassification, tashkentToday, validIncidentDate } from "./heuristics";

export { validIncidentDate };
import type { Classification } from "./types";

const ClassificationSchema = z.object({
  company_slug: z
    .string()
    .nullable()
    .describe("slug from the company list, or null if the company is not clear"),
  company_confidence: z
    .number()
    .describe("0..1, how sure you are about the company"),
  candidate_slugs: z
    .array(z.string())
    .describe("up to 3 most likely company slugs from the list, best first; empty if nothing fits"),
  topic_slug: z.string().describe("slug from the topic list"),
  amount_uzs: z
    .number()
    .nullable()
    .describe("money amount at stake in UZS, or null"),
  incident_date: z
    .string()
    .nullable()
    .describe("date when it happened, YYYY-MM-DD, only if stated or clearly implied; else null"),
  urgency: z.enum(["low", "normal", "high", "critical"]),
  fraud: z.boolean().describe("fraud, scam, stolen money, social engineering"),
  regulator: z
    .boolean()
    .describe("mentions the Central Bank, court, prosecutor or another regulator"),
  churn: z.boolean().describe("the customer says they will leave the company"),
  title: z
    .string()
    .describe("short neutral headline, max 80 chars, same language as the complaint"),
  has_company: z.boolean().describe("a specific company is named or clearly implied"),
  has_event: z
    .boolean()
    .describe("describes a concrete thing that happened (an event), not just an opinion or rating"),
  has_when: z.boolean().describe("says when it happened (date, day, 'yesterday', time)"),
  has_ask: z
    .boolean()
    .describe("says what the customer wants: refund, unblock, explanation, fix"),
  blocked: z
    .enum(["none", "insult", "private_person", "ad"])
    .describe("insult: mostly insults or obscenities; private_person: against a private individual (neighbour, friend, relative, landlord, taxi driver, 'Aziz aka') and no company is named; ad: advertising or spam; otherwise none"),
  personal: z
    .boolean()
    .describe("about the author's own case (their card, account, payment); false for a general outage like 'app is down for everyone'"),
  gratitude: z
    .boolean()
    .describe("the whole message is a thank-you about good service, not a problem"),
  has_who: z
    .boolean()
    .describe("names who helped: an employee, a branch, an office or the support team"),
  audience: z
    .enum(["retail", "business"])
    .describe("retail = a private person, business = a legal entity or a business product"),
});

const SYSTEM = `You classify customer complaints about companies in Uzbekistan for fikr.uz, a public complaint platform.
Complaints are written in Uzbek (Latin or Cyrillic), Russian, or a mix; they may be voice transcripts with recognition errors.

Rules:
- company_slug: pick ONLY from the company list. Match brand names, transliterations and typos (e.g. "тибиси" = TBC Bank). If no company is named or it is ambiguous, return null and a low confidence. Never guess a company that is not mentioned or clearly implied.
- topic_slug: pick ONLY from the topic list; prefer topics of the company's category; use "other" if nothing fits.
- urgency: critical = fraud, money lost or blocked large sums, safety; high = money stuck, card/account blocked, repeated unanswered requests; normal = typical service issue; low = suggestion or minor inconvenience.
- amount_uzs: convert "1,5 млн", "2 mln so'm", "500 ming" to a number in UZS. Null if there is no amount. Convert USD only if explicitly in dollars (1 USD ≈ 12 800 UZS). For a double charge the amount at stake is the duplicate charge, not the total.
- candidate_slugs: when you are not sure, list the closest companies (by name, alias or product mentioned) so the user can pick in one tap.
- incident_date: resolve "today/yesterday/bugun/kecha/в понедельник" against the current date given in the message. Never return a future date.
- title: neutral and factual, no personal data, no insults.
- has_event: "they are terrible" is an opinion (false); "my card was blocked" is an event (true).
- personal: false when the text only reports a general outage ("app not working", "ATMs down") with no own transaction or account involved.
- gratitude: true only when the message as a whole thanks the company ("rahmat", "спасибо, помогли"); a complaint that ends politely is not gratitude.
- has_who / has_event for gratitude: who helped (employee, branch, support) and what exactly they did. A bare "лучший банк!!!" has neither.
- ${AUDIENCE_RULES}`;

function catalogPrompt(catalog: Catalog): string {
  const companies = catalog.companies
    .map((c) => `${c.slug} | ${c.name} | ${c.category} | ${c.aliases.join(", ")}`)
    .join("\n");
  const topics = catalog.topics
    .map((t) => `${t.slug} | ${t.nameRu} / ${t.nameUz} | ${t.category ?? "any"}`)
    .join("\n");
  return `Companies (slug | name | category | aliases):\n${companies}\n\nTopics (slug | name | category):\n${topics}`;
}

/**
 * Классифицирует жалобу. Без ключа, при ошибке или отказе модели —
 * эвристики (алиасы, суммы, ключевые слова), чтобы бот работал всегда.
 */
export async function classifyComplaint(
  rawText: string,
  catalog: Catalog,
  opts: { useLlm?: boolean } = {},
): Promise<Classification> {
  // ПДн маскируем до любого разбора: в LLM и в подсказки уходит только маскированный текст.
  const text = maskPii(rawText).text;
  const fallback = heuristicClassification(text, catalog);
  // Бюджет LLM пользователя исчерпан — только эвристики.
  const llm = opts.useLlm === false ? null : getLlm();
  if (!llm) return fallback;

  try {
    const out = await llm.completeJson(ClassificationSchema, {
      tier: "fast",
      system: SYSTEM,
      context: catalogPrompt(catalog),
      maxTokens: 1000,
      user: `Today in Tashkent: ${tashkentToday()}.\nHints from keyword matching (may be wrong): companies=${JSON.stringify(fallback.candidateSlugs)}, amount=${fallback.amountUzs ?? "none"}.\n\nComplaint:\n${text}`,
    });
    if (!out) {
      console.warn(`[ai] classification fell back (${llm.name})`);
      return fallback;
    }

    const company = catalog.companies.find((c) => c.slug === out.company_slug);
    const topic = catalog.topics.find((t) => t.slug === out.topic_slug);
    return {
      companySlug: company?.slug ?? null,
      companyConfidence: company ? Math.min(1, Math.max(0, out.company_confidence)) : 0,
      candidateSlugs: [
        ...new Set(
          [company?.slug, ...out.candidate_slugs, ...fallback.candidateSlugs].filter(
            (s): s is string => Boolean(s) && catalog.companies.some((c) => c.slug === s),
          ),
        ),
      ],
      topicSlug: topic?.slug ?? "other",
      amountUzs: out.amount_uzs && out.amount_uzs > 0 ? Math.round(out.amount_uzs) : fallback.amountUzs,
      urgency: out.urgency,
      riskFlags: {
        // Ключевые слова страхуют модель: явное «мошенники» не теряем.
        fraud: out.fraud || fallback.riskFlags.fraud,
        regulator: out.regulator || fallback.riskFlags.regulator,
        churn: out.churn || fallback.riskFlags.churn,
      },
      incidentDate: validIncidentDate(out.incident_date) ?? fallback.incidentDate ?? null,
      title: out.title.slice(0, 120) || null,
      // Слова сильнее модели: явный «расчётный счёт» или «МЧЖ» не теряем.
      audience: heuristicAudience(text) === "business" ? "business" : out.audience,
      features: {
        hasCompany: out.has_company || Boolean(company),
        hasEvent: out.has_event,
        hasWhen: out.has_when || Boolean(validIncidentDate(out.incident_date)),
        hasAsk: out.has_ask,
        personal: out.personal,
        gratitude: out.gratitude,
        hasWho: out.has_who,
        blocked: out.blocked === "none" ? null : out.blocked,
      },
      source: "llm",
    };
  } catch (error) {
    console.error("[ai] classification failed, using heuristics", error);
    return fallback;
  }
}
