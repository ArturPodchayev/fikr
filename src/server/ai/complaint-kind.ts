/**
 * Тип отзыва по признакам, которые извлекает классификатор.
 * case — личный конкретный случай (лента, очередь кабинета, рейтинг);
 * signal — сбой «у всех не работает» (инциденты и «у меня тоже», без ленты и рейтинга);
 * thanks — благодарность: публикуем, только если названо кто помог и что сделал;
 * incomplete — не публикуем, бот задаёт один уточняющий вопрос о недостающем пункте.
 */

export type ComplaintKind = "case" | "signal" | "thanks";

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
  /** Благодарность, а не проблема: «спасибо, помогли». */
  gratitude?: boolean;
  /** Названо кто помог: сотрудник, отделение, служба поддержки. */
  hasWho?: boolean;
  /** Не публикуется никогда: оскорбления, частное лицо вместо компании, реклама. */
  blocked?: BlockReason | null;
}

export type BlockReason = "insult" | "private_person" | "ad";
export type Refusal = "company" | BlockReason;
export type PublishDecision = { kind: ComplaintKind } | { refuse: Refusal };

export type MissingPart = "company" | "event" | "when_or_ask" | "thanks_who" | "thanks_what";

export type KindDecision = { kind: ComplaintKind } | { missing: MissingPart };

/**
 * Решение при публикации, когда переспрашивать уже не будем: сюда приходят
 * только после одного уточняющего вопроса.
 *
 * Без компании, с оскорблениями, про частное лицо, реклама — не публикуем.
 * Не хватает «когда / чего хотите» — публикуем как конкретный отзыв.
 * Не видно события даже после вопроса — публикуем сигналом: в блок сбоев,
 * без таймера ответа и без рейтинга. «Ужасный банк» — это мнение, по нему
 * нельзя спрашивать с компании сроки и считать ей решаемость, но и выбрасывать
 * слова человека незачем.
 *
 * companyChosen: пользователь сам выбрал компанию в боте — это тоже «есть компания».
 */
export function publishDecision(
  f: ComplaintFeatures | null | undefined,
  companyChosen: boolean,
): PublishDecision {
  const blocked = blockReason(f, Boolean(f?.hasCompany) || companyChosen);
  if (blocked) return { refuse: blocked };
  const d = decideKind(f ? { ...f, hasCompany: f.hasCompany || companyChosen } : null);
  if ("kind" in d) return d;
  if (d.missing === "company") return { refuse: "company" };
  if (d.missing === "event") return { kind: "signal" };
  // Благодарность без «кто» или «что» публикуем как обычный отзыв:
  // в рейтинг такая не идёт, но и терять слова человека незачем.
  return { kind: "case" };
}

export function decideKind(f: ComplaintFeatures | null | undefined): KindDecision {
  // LLM не ответил — признаков нет: считаем конкретным отзывом, как раньше.
  if (!f) return { kind: "case" };
  if (!f.hasCompany) return { missing: "company" };
  if (f.gratitude) return decideThanks(f);
  if (!f.hasEvent) return { missing: "event" };
  if (!f.personal) return { kind: "signal" };
  if (f.hasWhen || f.hasAsk) return { kind: "case" };
  return { missing: "when_or_ask" };
}

/**
 * Благодарность публикуется как «Спасибо», только когда проверяемо:
 * названо кто помог (сотрудник, отделение, поддержка) и что именно сделал.
 * Иначе бот переспрашивает один раз — «Спасибо» без фактов накрутить нельзя.
 */
export function decideThanks(f: ComplaintFeatures): KindDecision {
  if (!f.hasWho) return { missing: "thanks_who" };
  if (!f.hasEvent) return { missing: "thanks_what" };
  return { kind: "thanks" };
}

/**
 * Человек вместо компании: «Aziz aka», «qo'shnim», «сосед», «таксист Бахтиёр».
 * Только маркеры частного лица; имя само по себе не ловим (оно бывает и у сотрудника банка).
 */
const PRIVATE_PERSON =
  /(?<![\p{L}'‘’`])(aka(?:m|si|mga|mni)?|opa(?:m|si|mga|mni)?|uka(?:m|si|mga|mni)?|singlim|qo['‘’`]?shni(?:m|miz|lar|ga|mga|si)?|taksist|do['‘’`]?st(?:im|imga|imni)?|tanish(?:im|imga|imni)?|qarindosh(?:im|imga|imni)?|ака|опа|апа|ука|қўшни\p{L}*|сосед\p{L}*|таксист\p{L}*|знаком(?:ый|ая|ого|ой|ому|ым|ую)|друг(?:а|у|ом)?|подруг\p{L}*|родственни\p{L}*|арендодател\p{L}*|квартирант\p{L}*|частник\p{L}*)(?![\p{L}'‘’`])/iu;

export function mentionsPrivatePerson(text: string): boolean {
  return PRIVATE_PERSON.test(text);
}

/**
 * Почему не публикуем никогда. «Частное лицо» — только когда компании нет:
 * «кассир Hamkorbank Азиз» — жалоба на компанию. Без LLM-признака спасает эвристика по тексту.
 */
export function blockReason(
  f: ComplaintFeatures | null | undefined,
  companyKnown: boolean,
  text?: string,
): BlockReason | null {
  if (f?.blocked === "private_person" || (!f?.blocked && text && mentionsPrivatePerson(text))) {
    return companyKnown ? null : "private_person";
  }
  return f?.blocked ?? null;
}
