import "server-only";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { Catalog } from "@/server/companies/match";
import { CLASSIFY_MODEL, getAnthropic, isAiConfigured } from "./client";
import { heuristicClassification } from "./heuristics";
import type { Classification } from "./types";

const ClassificationSchema = z.object({
  company_slug: z
    .string()
    .nullable()
    .describe("slug from the company list, or null if the company is not clear"),
  company_confidence: z
    .number()
    .describe("0..1, how sure you are about the company"),
  topic_slug: z.string().describe("slug from the topic list"),
  amount_uzs: z
    .number()
    .nullable()
    .describe("money amount at stake in UZS, or null"),
  urgency: z.enum(["low", "normal", "high", "critical"]),
  fraud: z.boolean().describe("fraud, scam, stolen money, social engineering"),
  regulator: z
    .boolean()
    .describe("mentions the Central Bank, court, prosecutor or another regulator"),
  churn: z.boolean().describe("the customer says they will leave the company"),
  title: z
    .string()
    .describe("short neutral headline, max 80 chars, same language as the complaint"),
});

const SYSTEM = `You classify customer complaints about companies in Uzbekistan for fikr.uz, a public complaint platform.
Complaints are written in Uzbek (Latin or Cyrillic), Russian, or a mix; they may be voice transcripts with recognition errors.

Rules:
- company_slug: pick ONLY from the company list. Match brand names, transliterations and typos (e.g. "тибиси" = TBC Bank). If no company is named or it is ambiguous, return null and a low confidence. Never guess a company that is not mentioned or clearly implied.
- topic_slug: pick ONLY from the topic list; prefer topics of the company's category; use "other" if nothing fits.
- urgency: critical = fraud, money lost or blocked large sums, safety; high = money stuck, card/account blocked, repeated unanswered requests; normal = typical service issue; low = suggestion or minor inconvenience.
- amount_uzs: convert "1,5 млн", "2 mln so'm", "500 ming" to a number in UZS. Null if there is no amount. Convert USD only if explicitly in dollars (1 USD ≈ 12 800 UZS).
- title: neutral and factual, no personal data, no insults.`;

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
  text: string,
  catalog: Catalog,
): Promise<Classification> {
  const fallback = heuristicClassification(text, catalog);
  if (!isAiConfigured()) return fallback;

  try {
    const response = await getAnthropic().messages.parse({
      model: CLASSIFY_MODEL,
      max_tokens: 2000,
      // Справочник стабилен между запросами — кэшируем его.
      system: [
        { type: "text", text: SYSTEM },
        { type: "text", text: catalogPrompt(catalog), cache_control: { type: "ephemeral" } },
      ],
      output_config: { effort: "low", format: zodOutputFormat(ClassificationSchema) },
      messages: [
        {
          role: "user",
          content: `Hints from keyword matching (may be wrong): companies=${JSON.stringify(fallback.candidateSlugs)}, amount=${fallback.amountUzs ?? "none"}.\n\nComplaint:\n${text}`,
        },
      ],
    });

    if (response.stop_reason === "refusal" || !response.parsed_output) {
      console.warn("[ai] classification fell back", response.stop_reason);
      return fallback;
    }
    const out = response.parsed_output;

    const company = catalog.companies.find((c) => c.slug === out.company_slug);
    const topic = catalog.topics.find((t) => t.slug === out.topic_slug);
    return {
      companySlug: company?.slug ?? null,
      companyConfidence: company ? Math.min(1, Math.max(0, out.company_confidence)) : 0,
      candidateSlugs: [
        ...new Set([company?.slug, ...fallback.candidateSlugs].filter((s): s is string => Boolean(s))),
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
      title: out.title.slice(0, 120) || null,
      source: "llm",
    };
  } catch (error) {
    console.error("[ai] classification failed, using heuristics", error);
    return fallback;
  }
}
