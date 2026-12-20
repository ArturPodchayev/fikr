import type { BlockReason, MissingPart } from "@/server/ai/complaint-kind";

/** Пределы полей формы и её состояние: отдельный модуль, чтобы их видел и клиент. */

export const MIN_TEXT_LENGTH = 15;
export const MAX_TEXT_LENGTH = 4000;
export const MAX_FIELD_LENGTH = 200;

export interface NewComplaintState {
  /** Введённое — возвращаем обратно в форму, чтобы человек ничего не потерял. */
  text?: string;
  companySlug?: string;
  companyQuery?: string;
  /** Банк-эмитент, когда отзыв про карту (Humo, Uzcard, Visa). */
  issuerSlug?: string;
  when?: string;
  ask?: string;
  /** О чём арбитр уже спрашивал: второй раз про то же не спрашиваем. */
  askedMissing?: MissingPart[];
  /** Один уточняющий вопрос арбитра. */
  need?: MissingPart;
  blocked?: BlockReason;
  error?:
    | "unauthorized"
    | "offer"
    | "short"
    | "long"
    | "company"
    | "issuer"
    | "limit_hour"
    | "limit_day"
    | "failed"
    | "photo_type"
    | "photo_big"
    | "photo_rejected"
    | "photo_failed";
  /** Похожие компании, когда введённое название не нашлось. */
  candidates?: { slug: string; name: string }[];
}
