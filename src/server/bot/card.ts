import type { Catalog } from "@/server/companies/match";
import { hasPii, maskPii } from "@/server/moderation/pii";
import type { Draft } from "./context";
import type { BotLang, BotT } from "./i18n";

const MAX_PREVIEW = 700;

export function formatUzs(amount: number): string {
  return Math.round(amount)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

/**
 * Карточка подтверждения: что именно уйдёт в публичную ленту.
 * Текст показываем уже с маской ПДн — пользователь видит итог до публикации.
 */
export function renderDraftCard(t: BotT, lang: BotLang, draft: Draft, catalog: Catalog): string {
  const c = draft.classification;
  const company = catalog.companies.find((x) => x.slug === draft.companySlug);
  const topic = catalog.topics.find((x) => x.slug === c?.topicSlug);
  const masked = maskPii(draft.text);

  const lines = [
    t("card.title"),
    "",
    t("card.company", { name: company?.name ?? t("card.companyUnknown") }),
  ];
  if (topic) lines.push(t("card.topic", { name: lang === "ru" ? topic.nameRu : topic.nameUz }));
  if (c?.amountUzs) lines.push(t("card.amount", { amount: formatUzs(c.amountUzs) }));
  if (c && (c.urgency === "high" || c.urgency === "critical")) lines.push(t("card.urgent"));

  const risks = c
    ? (["fraud", "regulator", "churn"] as const)
        .filter((k) => c.riskFlags[k])
        .map((k) => t(`card.risk.${k}`))
    : [];
  if (risks.length) lines.push(t("card.risks", { list: risks.join(", ") }));
  if (draft.photos.length) lines.push(t("card.photos", { count: draft.photos.length }));

  const preview =
    masked.text.length > MAX_PREVIEW ? `${masked.text.slice(0, MAX_PREVIEW)}…` : masked.text;
  lines.push("", t("card.text"), preview);
  if (hasPii(masked)) lines.push("", t("card.masked"));
  return lines.join("\n");
}
