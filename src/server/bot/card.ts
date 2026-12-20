import { publishDecision } from "@/server/ai/complaint-kind";
import type { Catalog } from "@/server/companies/match";
import { hasPii, maskPii } from "@/server/moderation/pii";
import type { Draft } from "./context";
import type { BotLang, BotT } from "./i18n";

const MAX_PREVIEW = 700;

const CATEGORY_EMOJI: Record<string, string> = {
  bank: "🏦",
  payments: "💳",
  telecom: "📶",
  services: "🛎",
};

const URGENCY_EMOJI = { low: "🟢", normal: "🟡", high: "🟠", critical: "🔴" } as const;

export function formatUzs(amount: number): string {
  return Math.round(amount)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

/** «17 декабря» / «17-dekabr» — дата без года, если год текущий. */
export function formatIncidentDate(isoDate: string, lang: BotLang, now: Date = new Date()): string {
  const date = new Date(`${isoDate}T12:00:00Z`);
  const sameYear = isoDate.slice(0, 4) === String(now.getUTCFullYear());
  if (lang === "uz") {
    const months = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
    const text = `${date.getUTCDate()}-${months[date.getUTCMonth()]}`;
    return sameYear ? text : `${date.getUTCFullYear()}-yil ${text}`;
  }
  return date.toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    ...(sameYear ? {} : { year: "numeric" }),
    timeZone: "UTC",
  });
}

/** Экранирование для parse_mode HTML: текст жалобы и названия — пользовательские данные. */
export function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Карточка подтверждения (parse_mode HTML): что именно уйдёт в публичную ленту.
 * Текст показываем уже с маской ПДн — пользователь видит итог до публикации.
 */
export function renderDraftCard(t: BotT, lang: BotLang, draft: Draft, catalog: Catalog): string {
  const c = draft.classification;
  const company = catalog.companies.find((x) => x.slug === draft.companySlug);
  const topic = catalog.topics.find((x) => x.slug === c?.topicSlug);
  const masked = maskPii(draft.text);
  const emoji = (company && CATEGORY_EMOJI[company.category]) ?? "🏢";

  const lines = [
    `${emoji} <b>${escapeHtml(company?.name ?? t("card.companyUnknown"))}</b>`,
  ];
  const decision = c?.features ? publishDecision(c.features, true) : null;
  // Отзыв про карту: «Карта Humo · банк TBC Bank».
  const issuer = draft.cardIssuerSlug ? catalog.companies.find((x) => x.slug === draft.cardIssuerSlug) : null;
  if (company && issuer) {
    lines.push(t("card.issuer", { system: escapeHtml(company.name), bank: escapeHtml(issuer.name) }));
  }
  if (decision && "kind" in decision) lines.push(t(`card.kind.${decision.kind}`));
  if (topic) lines.push(t("card.topic", { name: escapeHtml(lang === "ru" ? topic.nameRu : topic.nameUz) }));
  if (c?.incidentDate) lines.push(t("card.date", { date: formatIncidentDate(c.incidentDate, lang) }));
  if (draft.ask) lines.push(t("card.ask", { text: escapeHtml(maskPii(draft.ask).text) }));
  if (c?.amountUzs) lines.push(t("card.amount", { amount: `<b>${formatUzs(c.amountUzs)}</b>` }));
  if (c) lines.push(`${URGENCY_EMOJI[c.urgency]} ${t("card.urgency", { level: t(`alert.urgency.${c.urgency}`) })}`);

  const risks = c
    ? (["fraud", "regulator", "churn"] as const).filter((k) => c.riskFlags[k]).map((k) => t(`card.risk.${k}`))
    : [];
  if (risks.length) lines.push(`⚠️ ${risks.join(" · ")}`);

  const extras = [
    draft.photos.length ? t("card.photos", { count: draft.photos.length }) : null,
    draft.transcript ? t("card.fromVoice") : null,
  ].filter(Boolean);
  if (extras.length) lines.push(extras.join(" · "));

  const preview = masked.text.length > MAX_PREVIEW ? `${masked.text.slice(0, MAX_PREVIEW)}…` : masked.text;
  lines.push("", `<blockquote>${escapeHtml(preview)}</blockquote>`);
  if (hasPii(masked)) lines.push(t("card.masked"));
  lines.push("", t("card.confirm"));
  return lines.join("\n");
}
