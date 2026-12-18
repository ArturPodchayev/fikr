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
}

export type MissingPart = "company" | "event" | "when_or_ask";

export type KindDecision = { kind: ComplaintKind } | { missing: MissingPart };

/**
 * Тип для публикации, когда переспрашивать уже не будем: недостающий пункт
 * не блокирует — считаем конкретной жалобой (как при null от LLM).
 * Компанию здесь не проверяем: её выбирает пользователь в боте.
 */
export function draftKind(f: ComplaintFeatures | null | undefined): ComplaintKind {
  const d = decideKind(f ? { ...f, hasCompany: true } : null);
  return "kind" in d ? d.kind : "case";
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
