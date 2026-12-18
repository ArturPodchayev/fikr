import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { getAnthropic, isAiConfigured, WRITER_MODEL } from "./client";

export type Regulator = "cbu" | "consumer";

/** Банки и платёжки — ЦБ; остальные отрасли — орган защиты прав потребителей. */
export function regulatorFor(category: string): Regulator {
  return category === "bank" || category === "payments" ? "cbu" : "consumer";
}

export interface AppealInput {
  lang: "uz" | "ru";
  regulatorName: string;
  companyName: string;
  complaintNumber: number;
  complaintUrl: string;
  /** Текст жалобы (уже с маской ПДн) */
  body: string;
  createdAt: Date;
  daysSilent: number;
  amountUzs: number | null;
}

function formatDate(date: Date, lang: "uz" | "ru"): string {
  return date.toLocaleDateString(lang === "ru" ? "ru-RU" : "uz-UZ", {
    timeZone: "Asia/Tashkent",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

/** Шаблон без LLM — на случай отсутствия ключа или ошибки API. */
export function templateAppeal(input: AppealInput): string {
  const date = formatDate(input.createdAt, input.lang);
  const amount = input.amountUzs
    ? input.amountUzs.toLocaleString("ru-RU").replace(/\u00a0/g, " ")
    : null;

  if (input.lang === "ru") {
    return [
      `В ${input.regulatorName}`,
      "",
      `Обращение по поводу бездействия компании «${input.companyName}»`,
      "",
      `${date} я обратился(-ась) в «${input.companyName}» с жалобой (публичная жалоба №${input.complaintNumber}: ${input.complaintUrl}). За ${input.daysSilent} дн. компания не ответила.`,
      "",
      "Суть проблемы:",
      input.body,
      amount ? `\nСумма, о которой идёт речь: ${amount} сум.` : "",
      "",
      `Прошу рассмотреть обращение и обязать «${input.companyName}» дать ответ по существу и устранить нарушение моих прав как потребителя.`,
      "",
      "ФИО: ____________",
      "Телефон: ____________",
      `Дата: ${formatDate(new Date(), "ru")}`,
    ].join("\n");
  }

  return [
    `${input.regulatorName}ga`,
    "",
    `«${input.companyName}» kompaniyasining harakatsizligi yuzasidan murojaat`,
    "",
    `${date} kuni «${input.companyName}» kompaniyasiga shikoyat bilan murojaat qildim (ochiq shikoyat №${input.complaintNumber}: ${input.complaintUrl}). ${input.daysSilent} kun davomida kompaniya javob bermadi.`,
    "",
    "Muammoning mohiyati:",
    input.body,
    amount ? `\nGap ketayotgan summa: ${amount} so'm.` : "",
    "",
    `Murojaatimni ko'rib chiqib, «${input.companyName}» kompaniyasini mazmunan javob berishga va iste'molchi sifatidagi huquqlarim buzilishini bartaraf etishga majburlashingizni so'rayman.`,
    "",
    "F.I.Sh.: ____________",
    "Telefon: ____________",
    `Sana: ${formatDate(new Date(), "uz")}`,
  ].join("\n");
}

const SYSTEM = `You write formal written appeals from a consumer in Uzbekistan to a regulator about a company that ignored their complaint.
Write in the requested language only (Uzbek in Latin script, or Russian). Official but plain style, first person, 150-300 words.
Structure: addressee line; subject; facts (date of the complaint, public complaint number and link, how many days without an answer); the essence of the problem in the customer's own facts; a clear request to the regulator.
Use only facts from the input. Do not invent laws, article numbers, dates, amounts, names or contract numbers. Masked data (****) stays masked.
End with blank lines for the customer to fill in: full name, phone, date. Output only the letter text.`;

/**
 * Обращение в ЦБ / к регулятору. Sonnet 5.5 с серверным фолбэком
 * при отказе модели; при любой ошибке — шаблон, чтобы пользователь
 * всё равно получил готовый текст.
 */
export async function generateRegulatorAppeal(input: AppealInput): Promise<{
  text: string;
  source: "llm" | "template";
}> {
  if (!isAiConfigured()) return { text: templateAppeal(input), source: "template" };

  try {
    const response = await getAnthropic().beta.messages.create({
      model: WRITER_MODEL,
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium" },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: JSON.stringify({
            language: input.lang === "ru" ? "Russian" : "Uzbek (Latin)",
            regulator: input.regulatorName,
            company: input.companyName,
            complaint_number: input.complaintNumber,
            complaint_url: input.complaintUrl,
            complaint_date: formatDate(input.createdAt, input.lang),
            days_without_answer: input.daysSilent,
            amount_uzs: input.amountUzs,
            complaint_text: input.body,
          }),
        },
      ],
    });

    if (response.stop_reason === "refusal") {
      return { text: templateAppeal(input), source: "template" };
    }
    const text = response.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    return text ? { text, source: "llm" } : { text: templateAppeal(input), source: "template" };
  } catch (error) {
    console.error("[ai] appeal generation failed, using template", error);
    return { text: templateAppeal(input), source: "template" };
  }
}
