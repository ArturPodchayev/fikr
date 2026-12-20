import type { Context, SessionFlavor } from "grammy";
import type { MissingPart } from "@/server/ai/complaint-kind";
import type { Classification } from "@/server/ai/types";
import type { StoredFile } from "@/server/complaints/create";
import type { User } from "@/server/identity";
import type { BotLang, BotT } from "./i18n";

export type Step =
  | "idle"
  | "lang" // выбирает язык при онбординге
  | "contact" // ждём контакт
  | "awaiting_problem" // «Что случилось?»
  | "confirm" // карточка подтверждения
  | "company_search" // ввод названия компании
  | "edit_text" // ждём исправленный текст жалобы
  | "clarify" // «Не помогло» — ждём одну фразу, что не так
  | "resume_offer" // «Продолжить / Начать заново» — ждём нажатия, новый ввод откладываем
  | "card_issuer"; // отзыв про карту: ждём банк, который её выпустил

/** Черновик жалобы — живёт в сессии (Postgres) до публикации или отмены. */
export interface Draft {
  text: string;
  transcript: string | null;
  voice: StoredFile | null;
  photos: StoredFile[];
  classification: Classification | null;
  /** Выбранная компания (AI или пользователь) */
  companySlug: string | null;
  /** Пользователь выбрал компанию сам — повторная классификация её не меняет. */
  companyPickedByUser: boolean;
  /** То же для темы. */
  topicPickedByUser?: boolean;
  /** Тема, выбранная кнопкой ещё до текста: применяем к классификации. */
  preTopicSlug?: string;
  createdAt: number;
  /** О чём уже переспросили (каждый пункт — не больше одного раза). */
  askedMissing?: MissingPart[];
  /** Ждём ответ на «когда и чего хотите?» — он идёт в поля, не в текст. */
  pendingQuestion?: MissingPart;
  /** Из ответа на уточнение: дата случившегося и чего хочет автор. */
  answeredDate?: string | null;
  ask?: string | null;
  /** Текст жалобы прочитан со скриншота — «рекламу» по нему не определяем. */
  fromImage?: boolean;
  /** Последнее действие с черновиком — после паузы предлагаем «Продолжить / Начать заново». */
  touchedAt?: number;
  /** Отзыв про карту (Humo, Uzcard, Visa): банк, который её выпустил. */
  cardIssuerSlug?: string | null;
}

/** То, что прислали до подтверждения номера: продолжим после контакта, ничего не теряя. */
export interface Pending {
  text?: string;
  voice?: { fileId: string; uniqueId: string; duration: number; mimeType?: string };
  photos?: { fileId: string; uniqueId: string }[];
}

export interface SessionData {
  step: Step;
  pending?: Pending;
  lang?: BotLang;
  /** Язык выбран вручную — автоопределение по тексту его не меняет. */
  langManual?: boolean;
  /**
   * Payload из /start, пришедший до выбора языка: приглашение в кабинет, вход
   * на сайт, «у меня тоже». Доигрываем его сразу после выбора языка.
   */
  startPayload?: string;
  /**
   * Сотрудник компании нажал «Ответить» под уведомлением: следующий текст или
   * голосовое — это ответ по отзыву, а не новый отзыв от него как от клиента.
   */
  staffReplyTo?: { complaintId: string; at: number };
  draft?: Draft;
  /** «Не помогло» — к какой жалобе ждём уточнение (шаг clarify). */
  clarifyComplaintId?: string;
  /** Новый текст, пришедший поверх незаконченного черновика: ждёт «Начать заново». */
  queuedText?: string;
  /** Когда последний раз проверяли «молчит 3 дня» — не чаще раза в 10 минут. */
  overdueCheckedAt?: number;
  /** По каким обещаниям (id ответа) уже спросили «Выполнили?» при случайном контакте. */
  promiseAsked?: string[];
  /** Лимиты (см. bot/limits.ts): время LLM-вызовов и последних сообщений. */
  llmCalls?: number[];
  msgTimes?: number[];
  floodWarnedAt?: number;
  /** Отзыв из Mini App на iPhone опубликован без фото: следующий снимок — к нему. */
  photoFor?: { complaintId: string; number: number; at: number };
}

export type BotContext = Context &
  SessionFlavor<SessionData> & {
    t: BotT;
    lang: BotLang;
    /** Короткий id апдейта: в логах и в сообщении об ошибке («Код ошибки»). */
    requestId: string;
    /** Подтверждённый пользователь или null до шага с контактом */
    user: User | null;
  };

export function initialSession(): SessionData {
  return { step: "idle" };
}

export function emptyDraft(): Draft {
  return {
    text: "",
    transcript: null,
    voice: null,
    photos: [],
    classification: null,
    companySlug: null,
    companyPickedByUser: false,
    createdAt: Date.now(),
  };
}

export const DRAFT_TTL_MS = 24 * 60 * 60_000;
