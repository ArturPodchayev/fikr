/**
 * Тип жалобы по признакам, которые извлекает классификатор.
 * case — личный конкретный случай (лента, очередь кабинета, рейтинг);
 * signal — сбой «у всех не работает» (инциденты и «у меня тоже», без ленты и рейтинга);
 * incomplete — не публикуем, бот задаёт один уточняющий вопрос о недостающем пункте.
 */

export type ComplaintKind = "case" | "signal";

export interface ComplaintFeatures {
  /** Названа компания (или выбрана пользователем). */
  hasCompany: boolean;
  /** Описано событие (что произошло), а не только оценка («ужасный банк»). */
  hasEvent: boolean;
  /** Есть когда (дата, «вчера», «с утра»). */
  hasWhen: boolean;
  /** Есть просьба / ожидание к компании (вернуть, разблокировать, объяснить). */
  hasAsk: boolean;
  /** Личный случай автора (его карта, его перевод), а не общий сбой. */
  personal: boolean;
  /** Не публикуется никогда: оскорбления, частное лицо вместо компании, реклама. */
  blocked?: BlockReason | null;
}

export type BlockReason = "insult" | "private_person" | "ad";
export type Refusal = "company" | "event" | BlockReason;
export type PublishDecision = { kind: ComplaintKind } | { refuse: Refusal };

export type MissingPart = "company" | "event" | "when_or_ask";

export type KindDecision = { kind: ComplaintKind } | { missing: MissingPart };

/**
 * Решение при публикации, когда переспрашивать уже не будем.
 * Без компании или события, с оскорблениями, про частное лицо, реклама — не публикуем никогда.
 * Не хватает только «когда / чего хотите» — публикуем как конкретную.
 * companyChosen: пользователь сам выбрал компанию в боте — это тоже «есть компания».
 */
export function publishDecision(
  f: ComplaintFeatures | null | undefined,
  companyChosen: boolean,
): PublishDecision {
  if (f?.blocked) return { refuse: f.blocked };
  const d = decideKind(f ? { ...f, hasCompany: f.hasCompany || companyChosen } : null);
  if ("kind" in d) return d;
  if (d.missing === "when_or_ask") return { kind: "case" };
  return { refuse: d.missing };
}

export function decideKind(f: ComplaintFeatures | null | undefined): KindDecision {
  // LLM не ответил — признаков нет: считаем конкретной жалобой, как раньше.
  if (!f) return { kind: "case" };
  if (!f.hasCompany) return { missing: "company" };
  if (!f.hasEvent) return { missing: "event" };
  if (!f.personal) return { kind: "signal" };
  if (f.hasWhen || f.hasAsk) return { kind: "case" };
  return { missing: "when_or_ask" };
}
