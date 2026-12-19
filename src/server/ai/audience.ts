import { z } from "zod";
import { normalize } from "@/server/companies/match";
import { getLlm } from "@/server/llm";
import { maskPii } from "@/server/moderation/pii";

/**
 * Сегмент клиента: физлицо (retail) или юрлицо (business). Нужен кабинету —
 * бизнес-жалобы разбирает другая команда и метрики у них свои. Пользователя
 * об этом не спрашиваем: сегмент определяется по тексту.
 */

export const AUDIENCES = ["retail", "business"] as const;
export type Audience = (typeof AUDIENCES)[number];

export function isAudience(value: unknown): value is Audience {
  return value === "retail" || value === "business";
}

/** Фильтр агрегатов кабинета: «все», только физлица, только юрлица. */
export type AudienceFilter = "all" | Audience;

export function isAudienceFilter(value: unknown): value is AudienceFilter {
  return value === "all" || isAudience(value);
}

/**
 * Срез по сегменту клиента для страниц кабинета: значение из ?aud=, а без него
 * сегмент сотрудника (business_members.default_audience); null — все отзывы.
 */
export function audienceFromQuery(
  value: string | string[] | undefined,
  fallback: Audience | null,
): AudienceFilter {
  const first = Array.isArray(value) ? value[0] : value;
  return isAudienceFilter(first) ? first : (fallback ?? "all");
}

/** Сегмент отзывов стора (market_reviews.segment) для этого сегмента клиента. */
export function segmentForAudience(audience: AudienceFilter): Audience | null {
  return audience === "all" ? null : audience;
}

/**
 * Явные признаки юрлица. Каждый сам по себе достаточен: форма собственности,
 * корпоративные продукты, слова о своей фирме. «Карта», «перевод», «кредит»
 * сюда не входят — они одинаково бывают у физлица.
 */
const BUSINESS = [
  // Формы собственности и регистрация.
  /(?<!\p{L})(ооо|оао|зао|ao(?!\p{L})|мчж|mchj|ятт|yatt|ip(?!\p{L})|ип(?!\p{L})|xususiy korxona|tadbirkor|предпринимател)/u,
  // «юр.лицо», «юрлицо», «yur. shaxs» — так пишут чаще, чем «юридическое лицо».
  /(юр\.?\s?лиц|юридическ\p{L}* лиц|yur\.?\s?shaxs|yuridik shaxs)/u,
  /(?<!\p{L})(инн|stir|стир|жшшир|oked|оквэд|хозяйствующ)/u,
  // Корпоративные продукты банков.
  /(расч[ёе]тн\p{L}* сч[ёе]т|hisob raqam|raschyot|корпоративн\p{L}* карт|korporativ karta|бизнес[- ]карт|biznes karta)/u,
  /(зарплатн\p{L}* проект|ish haqi loyiha|oylik loyiha|эквайринг|ekvayring|p2p[- ]эквайринг|торгов\p{L}* эквайринг)/u,
  /(вэд(?!\p{L})|внешнеэкономическ|валютн\p{L}* контрол|экспортн\p{L}* контракт|import shartnoma|eksport shartnoma|swift[- ]перевод)/u,
  /(бизнес[- ]прилож|biznes ilova|business[- ]?(app|online)|интернет[- ]банк для бизнеса|корпоративн\p{L}* (клиент|кабинет|интернет))/u,
  /(онлайн[- ]касс|onlayn kassa|ккм(?!\p{L})|фискальн\p{L}* модул|терминал для (магазин|бизнес))/u,
  // Говорит от лица фирмы.
  /(наш\p{L}* (компани|фирм|организаци|предприяти)|нашей компании|kompaniyamiz|firmamiz|tashkilotimiz|korxonamiz)/u,
  /(сотрудник\p{L}* наш|наши сотрудники|штат сотрудник|xodimlarimiz)/u,
] as const;

/**
 * Признаки юрлица в тексте. null — ничего корпоративного не нашли; решение
 * «значит, физлицо» принимает вызывающий, чтобы «неуверен» оставался retail.
 */
export function businessSigns(text: string): string[] {
  const t = normalize(text);
  return BUSINESS.filter((re) => re.test(t)).map((re) => re.source.slice(0, 24));
}

/** Сегмент без LLM: признаки юрлица или, по умолчанию, физлицо. */
export function heuristicAudience(text: string): Audience {
  return businessSigns(text).length > 0 ? "business" : "retail";
}

const BatchSchema = z.object({
  items: z
    .array(
      z.object({
        i: z.number().describe("index of the complaint from the input list"),
        audience: z.enum(["retail", "business"]),
      }),
    )
    .describe("one entry per complaint, in the same order"),
});

export const AUDIENCE_RULES = `audience: who the customer is.
- "business" ONLY when the text shows a legal entity or a business product: a company form (OOO/ООО/МЧЖ/MCHJ/YaTT/ЯТТ/ИП/xususiy korxona), a tax or registration id (ИНН/STIR), a settlement/current account (расчётный счёт, hisob raqam), a corporate or business card, a payroll project (зарплатный проект), acquiring (эквайринг), foreign trade (ВЭД, валютный контроль, export/import contract), a bank's business app or corporate internet bank, an online cash register, or the author speaking for their firm ("наша компания", "kompaniyamiz", "наши сотрудники").
- Everything else is "retail": a personal card, transfer, loan, deposit, mobile app, ATM, a salary received as an employee.
- Not sure — "retail".`;

/**
 * Сегмент пачкой: для бэкфилла существующих отзывов. Один запрос на пачку,
 * нераспознанные позиции (модель пропустила, нет ключа, ошибка) — по словам.
 */
export async function classifyAudienceBatch(texts: string[]): Promise<Audience[]> {
  const fallback = texts.map(heuristicAudience);
  const llm = getLlm();
  if (!llm || !texts.length) return fallback;

  const numbered = texts
    .map((t, i) => `#${i}: ${maskPii(t).text.replace(/\s+/g, " ").slice(0, 600)}`)
    .join("\n\n");
  try {
    const out = await llm.completeJson(BatchSchema, {
      tier: "fast",
      system: `You label customer complaints about companies in Uzbekistan by customer segment.\nComplaints are in Uzbek (Latin or Cyrillic), Russian or a mix.\n\n${AUDIENCE_RULES}\n\nReturn one item per complaint, with its index.`,
      maxTokens: 50 + texts.length * 20,
      user: `Complaints:\n\n${numbered}`,
    });
    if (!out) return fallback;
    const result = [...fallback];
    for (const item of out.items) {
      if (Number.isInteger(item.i) && item.i >= 0 && item.i < texts.length) {
        // Слова сильнее модели: явный «расчётный счёт» не теряем.
        result[item.i] = fallback[item.i] === "business" ? "business" : item.audience;
      }
    }
    return result;
  } catch (error) {
    console.error("[ai] audience batch failed, using keywords", error);
    return fallback;
  }
}
