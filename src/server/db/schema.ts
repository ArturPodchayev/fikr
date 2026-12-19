import { sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  real,
  serial,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { ReplyCheck } from "@/server/ai/reply-check";

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

// ---------------------------------------------------------------- enums

export const complaintStatus = pgEnum("complaint_status", [
  "new", // создана, компания ещё не открывала
  "in_progress", // компания взяла в работу
  "answered", // компания ответила, ждём реакции автора
  "resolved", // автор подтвердил «решено»
  "not_resolved", // автор нажал «ещё нет»
  "escalated", // автор отправил обращение в ЦБ
]);

/** case — конкретный личный случай; signal — сигнал о сбое (только инциденты и «у меня тоже»). */
export const complaintKind = pgEnum("complaint_kind", ["case", "signal", "thanks"]);
export const urgency = pgEnum("urgency", ["low", "normal", "high", "critical"]);
/**
 * Уровень доверия: только Telegram → номер +998 подтверждён → биометрия Able ID.
 * Значение 'myid' осталось в типе Postgres (значения enum не удаляются), код его не выдаёт.
 */
export const trustLevel = pgEnum("trust_level", ["telegram", "phone", "able"]);
export const contentSource = pgEnum("content_source", ["web", "bot", "tma"]);
export const messageAuthor = pgEnum("message_author", [
  "user",
  "company",
  "system",
]);
export const messageVisibility = pgEnum("message_visibility", [
  "public",
  "private",
]);
export const memberRole = pgEnum("member_role", ["owner", "agent"]);
export const reportStatus = pgEnum("report_status", [
  "open",
  "accepted",
  "rejected",
]);

// ---------------------------------------------------------------- users

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  telegramId: bigint("telegram_id", { mode: "number" }).unique(),
  telegramUsername: text("telegram_username"),
  firstName: text("first_name"),
  lastName: text("last_name"),
  phone: text("phone"),
  lang: text("lang").notNull().default("uz"),
  /** Момент последней успешной верификации личности (любой провайдер). */
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  /** Пересчитывается по identity_verifications при каждой верификации (refreshTrustLevel). */
  trustLevel: trustLevel("trust_level").notNull().default("telegram"),
  /** Принятая редакция оферты (OFFER_VERSION) и момент акцепта. */
  offerVersion: text("offer_version"),
  offerAcceptedAt: timestamp("offer_accepted_at", { withTimezone: true }),
  isAdmin: boolean("is_admin").notNull().default(false),
  /** Демо-данные (npm run demo:seed); удаляются npm run demo:clear. */
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: createdAt(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
});

/** История верификаций: telegram_phone, telegram_oidc, able_id. */
export const identityVerifications = pgTable(
  "identity_verifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    subject: text("subject").notNull(), // телефон / внешний id
    payload: jsonb("payload").$type<Record<string, unknown>>(),
    verifiedAt: timestamp("verified_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("identity_verifications_provider_subject_idx").on(
      t.provider,
      t.subject,
    ),
  ],
);

/** Статус попытки Able ID; «истекла» = pending старше 10 минут, считается при чтении. */
export const ableAttemptStatus = pgEnum("able_attempt_status", ["pending", "passed", "failed"]);

/**
 * Попытки биометрической проверки Able ID.
 * ПИНФЛ не храним: subject_hash = HMAC-SHA256(SESSION_SECRET, pinfl).
 */
export const ableAttempts = pgTable("able_attempts", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  transactionId: text("transaction_id").notNull().unique(),
  attemptId: text("attempt_id").unique(),
  subjectHash: text("subject_hash").notNull(),
  status: ableAttemptStatus("status").notNull().default("pending"),
  errorCode: integer("error_code"),
  channel: text("channel").$type<"web" | "tma">().notNull().default("web"),
  /** Язык, на котором человек проходил проверку: страницы возврата берут его отсюда. */
  lang: text("lang").$type<"uz" | "ru">().notNull().default("uz"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
});

// ---------------------------------------------------------------- catalog

/** Отрасли — данные, а не enum: новая отрасль добавляется вставкой строки. */
export const categories = pgTable("categories", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  nameUz: text("name_uz").notNull(),
  nameRu: text("name_ru").notNull(),
  sort: integer("sort").notNull().default(100),
});

export const companies = pgTable(
  "companies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    categoryId: integer("category_id")
      .notNull()
      .references(() => categories.id),
    /** Юридическое название: «АКБ «Hamkorbank»». */
    legalName: text("legal_name"),
    logoUrl: text("logo_url"),
    website: text("website"),
    /** Бейджи: state | systemic | digital | foreign | islamic. */
    flags: jsonb("flags").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    descriptionUz: text("description_uz"),
    descriptionRu: text("description_ru"),
    isPilot: boolean("is_pilot").notNull().default(false),
    karma: integer("karma").notNull().default(0),
    /** Когда компания подключила кабинет. */
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("companies_category_idx").on(t.categoryId)],
);

/** Варианты написания для классификации и поиска: «ТБС», «tibisi», «TBC». */
export const companyAliases = pgTable(
  "company_aliases",
  {
    id: serial("id").primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    alias: text("alias").notNull(),
  },
  (t) => [
    uniqueIndex("company_aliases_company_alias_idx").on(t.companyId, t.alias),
    index("company_aliases_alias_idx").on(sql`lower(${t.alias})`),
  ],
);

export const branches = pgTable(
  "branches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    region: text("region"),
    city: text("city"),
  },
  (t) => [index("branches_company_idx").on(t.companyId)],
);

export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
  },
  (t) => [index("products_company_idx").on(t.companyId)],
);

/** Темы жалоб. category_id = null — общая тема для всех отраслей. */
export const topics = pgTable("topics", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  nameUz: text("name_uz").notNull(),
  nameRu: text("name_ru").notNull(),
  categoryId: integer("category_id").references(() => categories.id),
});

// ---------------------------------------------------------------- business

export const businessMembers = pgTable(
  "business_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    email: text("email").unique(),
    /** Общий пароль компании (запасной вход). null — сотрудник входит только по приглашению. */
    passwordHash: text("password_hash"),
    name: text("name"),
    role: memberRole("role").notNull().default("agent"),
    /** Куда слать алерты о всплесках. */
    telegramChatId: bigint("telegram_chat_id", { mode: "number" }),
    /** Личный вход через Telegram: id пользователя из OIDC. Один аккаунт — один сотрудник. */
    telegramUserId: bigint("telegram_user_id", { mode: "number" }).unique(),
    /** «/notify off» в боте: уведомления о новых отзывах включены по умолчанию. */
    notifyOff: boolean("notify_off").notNull().default(false),
    /** Блок сотрудника: отзывы физлиц, юрлиц или (null) все. */
    defaultAudience: text("default_audience").$type<"retail" | "business">(),
    isDemo: boolean("is_demo").notNull().default(false),
    /** Первый вход сотрудника: кабинет подтверждён компанией. null — ещё не заходили. */
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    /** Доступ отозван во вкладке «Команда»: сессия больше не действует. */
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    /** Онбординг-тур показан: null — сотрудник его ещё не видел. */
    tourSeenAt: timestamp("tour_seen_at", { withTimezone: true }),
    /** Предыдущий заход в кабинет: по нему считаем сводку «с прошлого визита». */
    lastVisitAt: timestamp("last_visit_at", { withTimezone: true }),
    /** Принятая сотрудником редакция оферты для компаний и момент акцепта. */
    offerVersion: text("offer_version"),
    offerAcceptedAt: timestamp("offer_accepted_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("business_members_company_idx").on(t.companyId)],
);

/**
 * Одноразовое приглашение в кабинет: ссылка живёт 72 часа и сгорает при входе.
 * Самого токена в БД нет — только его sha256.
 */
export const cabinetInvites = pgTable(
  "cabinet_invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    role: memberRole("role").notNull().default("agent"),
    /** Кто выписал: сотрудник из кабинета; null — скрипт npm run invite. */
    createdBy: uuid("created_by").references(() => businessMembers.id, { onDelete: "set null" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    /** Сотрудник, которым приглашение закрыли. */
    memberId: uuid("member_id").references(() => businessMembers.id, { onDelete: "set null" }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("cabinet_invites_company_idx").on(t.companyId)],
);

/** Ссылка-вход на почту (magic link): одноразовая, живёт 30 минут. */
export const cabinetLoginLinks = pgTable(
  "cabinet_login_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => businessMembers.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("cabinet_login_links_member_idx").on(t.memberId)],
);

/** Фидбек о кабинете: что полезно, чего не хватает, оценка 1–5. */
export const cabinetFeedback = pgTable(
  "cabinet_feedback",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    memberId: uuid("member_id").references(() => businessMembers.id, { onDelete: "set null" }),
    useful: text("useful"),
    missing: text("missing"),
    /** 1..5 */
    score: smallint("score"),
    createdAt: createdAt(),
  },
  (t) => [index("cabinet_feedback_company_idx").on(t.companyId, t.createdAt)],
);

export const companySettings = pgTable("company_settings", {
  companyId: uuid("company_id")
    .primaryKey()
    .references(() => companies.id, { onDelete: "cascade" }),
  toneOfVoice: text("tone_of_voice"),
  /** Сколько жалоб за час считается всплеском. */
  alertThreshold: integer("alert_threshold").notNull().default(5),
});

export const responseTemplates = pgTable("response_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => companies.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  body: text("body").notNull(),
  createdAt: createdAt(),
});

/** Отметки на графиках: «релиз приложения», «сбой процессинга». */
export const companyEvents = pgTable("company_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => companies.id, { onDelete: "cascade" }),
  date: date("date").notNull(),
  label: text("label").notNull(),
});

// ---------------------------------------------------------------- complaints

export interface RiskFlags {
  fraud?: boolean;
  regulator?: boolean;
  churn?: boolean;
  amountUzs?: number;
}

export const complaints = pgTable(
  "complaints",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Короткий публичный номер для URL: /c/123 */
    number: serial("number").notNull().unique(),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id),
    branchId: uuid("branch_id").references(() => branches.id),
    productId: uuid("product_id").references(() => products.id),
    topicId: integer("topic_id").references(() => topics.id),
    title: text("title"),
    /** Текст после автомаски ПДн — только он хранится и показывается. */
    body: text("body").notNull(),
    lang: text("lang"),
    source: contentSource("source").notNull(),
    voiceUrl: text("voice_url"),
    transcript: text("transcript"),
    urgency: urgency("urgency").notNull().default("normal"),
    riskFlags: jsonb("risk_flags")
      .$type<RiskFlags>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    amount: numeric("amount", { precision: 16, scale: 2 }),
    /** Когда случилось (из текста, AI/эвристика; пользователь видит в карточке до публикации). */
    incidentDate: date("incident_date", { mode: "string" }),
    /** Чего автор хочет от компании (ответ на уточняющий вопрос бота, с маской ПДн). */
    ask: text("ask"),
    status: complaintStatus("status").notNull().default("new"),
    kind: complaintKind("kind").notNull().default("case"),
    /**
     * Сегмент клиента: физлицо или юрлицо, определяется классификатором по
     * тексту. null — отзыв ещё не размечен (до бэкфилла). Текстом, а не enum:
     * так же, как market_reviews.segment, с которым он сопоставляется.
     */
    audience: text("audience").$type<"retail" | "business">(),
    aiConfidence: real("ai_confidence"),
    /** Скрыта модерацией. */
    hiddenAt: timestamp("hidden_at", { withTimezone: true }),
    firstResponseAt: timestamp("first_response_at", { withTimezone: true }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    /** Когда автору предложили обращение в ЦБ (чтобы не предлагать повторно). */
    appealOfferedAt: timestamp("appeal_offered_at", { withTimezone: true }),
    /** Автор попросил: «отправить в ЦБ через 3 дня, если не ответят». */
    appealRequestedAt: timestamp("appeal_requested_at", { withTimezone: true }),
    /** Демо-жалоба: на сайте помечается плашкой, удаляется npm run demo:clear. */
    isDemo: boolean("is_demo").notNull().default(false),
    /** Перенос из открытого источника: «Facebook, группа потребителей». Автора у нас нет,
     * в счётчики пользователей и в рейтинг такая жалоба не идёт, на сайте — плашка. */
    sourceName: text("source_name"),
    /** Ссылка на исходный пост: по ней же дедуп при повторном импорте. */
    sourceUrl: text("source_url"),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("complaints_company_created_idx").on(t.companyId, t.createdAt),
    index("complaints_status_idx").on(t.status),
    index("complaints_created_idx").on(t.createdAt),
    index("complaints_author_idx").on(t.authorId),
    uniqueIndex("complaints_source_url_idx").on(t.sourceUrl),
  ],
);

export const attachmentKind = pgEnum("attachment_kind", ["voice", "photo"]);

/**
 * Файлы жалобы в приватном бакете Supabase Storage (голос, фото чека).
 * Публично не показываются: могут содержать ПДн.
 */
export const complaintAttachments = pgTable(
  "complaint_attachments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    complaintId: uuid("complaint_id")
      .notNull()
      .references(() => complaints.id, { onDelete: "cascade" }),
    kind: attachmentKind("kind").notNull(),
    /** Путь в бакете: <bucket>/<path> */
    storagePath: text("storage_path").notNull(),
    mimeType: text("mime_type"),
    sizeBytes: integer("size_bytes"),
    /** ПДн на картинке закрашены до сохранения (оригинал не хранится). */
    redacted: boolean("redacted").notNull().default(false),
    /** Факты со скриншота: сумма, валюта, дата, компания. */
    facts: jsonb("facts").$type<{ amount: number | null; currency: string | null; date: string | null; company: string | null }>(),
    createdAt: createdAt(),
  },
  (t) => [index("complaint_attachments_complaint_idx").on(t.complaintId)],
);

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    complaintId: uuid("complaint_id")
      .notNull()
      .references(() => complaints.id, { onDelete: "cascade" }),
    authorType: messageAuthor("author_type").notNull(),
    userId: uuid("user_id").references(() => users.id),
    memberId: uuid("member_id").references(() => businessMembers.id),
    body: text("body").notNull(),
    visibility: messageVisibility("visibility").notNull().default("public"),
    fromAiDraft: boolean("from_ai_draft").notNull().default(false),
    /** AI-проверка публичного ответа компании (по делу / отписка); null — не проверяли. */
    check: jsonb("check").$type<ReplyCheck>(),
    /** Обещанный в ответе срок (из check), для таймера «обещано до …». */
    promisedUntil: date("promised_until", { mode: "string" }),
    /** Автор ответил «Выполнили?»: true — да, false — нет, null — не спрашивали или молчит. */
    promiseKept: boolean("promise_kept"),
    promiseAnsweredAt: timestamp("promise_answered_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("messages_complaint_idx").on(t.complaintId, t.createdAt)],
);

/**
 * Черновик ответа компании, отправленный сотруднику в Telegram:
 * [Отправить] [Править] [Открыть в кабинете]. Один черновик — один сотрудник.
 */
export const replyDrafts = pgTable(
  "reply_drafts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    complaintId: uuid("complaint_id")
      .notNull()
      .references(() => complaints.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => businessMembers.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    check: jsonb("check").$type<ReplyCheck>(),
    /** Текст от AI без правок сотрудника. */
    fromAi: boolean("from_ai").notNull().default(true),
    chatId: bigint("chat_id", { mode: "number" }).notNull(),
    /** Сообщение с черновиком и кнопками; ответом на него (или на подсказку «Править») присылают свой текст. */
    cardMessageId: integer("card_message_id"),
    promptMessageId: integer("prompt_message_id"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("reply_drafts_chat_idx").on(t.chatId)],
);

/** Оценка автора. Писать сюда может только автор жалобы (проверка на сервере). */
export const resolutions = pgTable("resolutions", {
  complaintId: uuid("complaint_id")
    .primaryKey()
    .references(() => complaints.id, { onDelete: "cascade" }),
  resolved: boolean("resolved").notNull(),
  rating: smallint("rating"), // 1..5
  comment: text("comment"),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/** «Что сломалось сейчас» — всплеск жалоб на компанию. */
export const incidents = pgTable(
  "incidents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    topicId: integer("topic_id").references(() => topics.id),
    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    complaintCount: integer("complaint_count").notNull().default(0),
    alertedAt: timestamp("alerted_at", { withTimezone: true }),
  },
  (t) => [index("incidents_company_started_idx").on(t.companyId, t.startedAt)],
);

/**
 * «У меня тоже» — к инциденту или к конкретной жалобе.
 * voter_key: `user:<uuid>` или `anon:<posthog distinct id>`.
 */
export const meToo = pgTable(
  "me_too",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    incidentId: uuid("incident_id").references(() => incidents.id, {
      onDelete: "cascade",
    }),
    complaintId: uuid("complaint_id").references(() => complaints.id, {
      onDelete: "cascade",
    }),
    voterKey: text("voter_key").notNull(),
    userId: uuid("user_id").references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("me_too_incident_voter_idx")
      .on(t.incidentId, t.voterKey)
      .where(sql`${t.incidentId} is not null`),
    uniqueIndex("me_too_complaint_voter_idx")
      .on(t.complaintId, t.voterKey)
      .where(sql`${t.complaintId} is not null`),
  ],
);

export const regulatorAppeals = pgTable("regulator_appeals", {
  id: uuid("id").primaryKey().defaultRandom(),
  complaintId: uuid("complaint_id")
    .notNull()
    .references(() => complaints.id, { onDelete: "cascade" }),
  text: text("text").notNull(),
  lang: text("lang").notNull(),
  createdAt: createdAt(),
  /** Когда автор скопировал / отправил обращение. */
  sentAt: timestamp("sent_at", { withTimezone: true }),
});

export const karmaLog = pgTable(
  "karma_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    delta: integer("delta").notNull(),
    reason: text("reason").notNull(),
    complaintId: uuid("complaint_id").references(() => complaints.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
  },
  (t) => [index("karma_log_company_idx").on(t.companyId, t.createdAt)],
);

// ---------------------------------------------------------------- moderation

export const moderationReports = pgTable(
  "moderation_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    complaintId: uuid("complaint_id")
      .notNull()
      .references(() => complaints.id, { onDelete: "cascade" }),
    reporterKey: text("reporter_key").notNull(),
    reason: text("reason").notNull(), // insult | personal_data | spam | false_info | other
    comment: text("comment"),
    status: reportStatus("status").notNull().default("open"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("moderation_reports_once_idx").on(t.complaintId, t.reporterKey),
  ],
);

/** Журнал модерации: и автоматические действия (маска ПДн), и ручные. */
export const moderationLog = pgTable(
  "moderation_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    complaintId: uuid("complaint_id").references(() => complaints.id, {
      onDelete: "set null",
    }),
    action: text("action").notNull(), // pii_masked | hidden | restored | report_accepted | report_rejected
    actor: text("actor").notNull(), // system | user:<uuid>
    details: jsonb("details").$type<Record<string, unknown>>(),
    createdAt: createdAt(),
  },
  (t) => [index("moderation_log_complaint_idx").on(t.complaintId)],
);

// ---------------------------------------------------------------- bot

/**
 * Сессии grammY. Бот не держит состояние в памяти: webhook на Vercel
 * и long polling на ВМ работают с одной и той же таблицей.
 */
/** Одноразовые токены входа на сайт из бота (jti): сработал — строка есть, второй раз не пустим. */
export const loginTokens = pgTable("login_tokens", {
  jti: uuid("jti").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }).notNull().defaultNow(),
});

export const botSessions = pgTable("bot_sessions", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// ---------------------------------------------------------------- analytics

/**
 * Сырые события продукта. Дублируют PostHog, чтобы цифры для жюри
 * (регистрации, жалобы, решения) можно было проверить прямо в нашей БД.
 */
export const analyticsEvents = pgTable(
  "analytics_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    name: text("name").notNull(),
    userId: uuid("user_id"),
    anonId: text("anon_id"),
    source: text("source"), // web | bot | tma | server
    props: jsonb("props")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: createdAt(),
  },
  (t) => [
    index("analytics_events_name_created_idx").on(t.name, t.createdAt),
    index("analytics_events_user_idx").on(t.userId),
  ],
);

/**
 * Отзывы о бизнес-приложениях и отделениях банков из публичных источников
 * (Google Play, App Store, карты). Нужны кабинету для сравнения с рынком.
 * В ленту, рейтинг и статистику fikrhaq не попадают: это чужие площадки,
 * компания через нас их не получала. Тексты отзывов не храним — только
 * агрегируемые поля, показываем исключительно сводки.
 */
export const marketReviews = pgTable(
  "market_reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Ключ строки исходной таблицы: по нему импорт идемпотентен. */
    externalId: text("external_id").notNull(),
    source: text("source").notNull(),
    /** Название банка как в источнике — на случай, если компания не сопоставилась. */
    bankName: text("bank_name").notNull(),
    companyId: uuid("company_id").references(() => companies.id, { onDelete: "set null" }),
    product: text("product"),
    reviewedOn: date("reviewed_on", { mode: "string" }).notNull(),
    rating: integer("rating"),
    lang: text("lang"),
    /** positive | negative | neutral */
    sentiment: text("sentiment").notNull(),
    /** Слаг темы, см. MARKET_CATEGORIES. */
    category: text("category").notNull(),
    categoryExtra: text("category_extra"),
    /**
     * Что это за пост, см. POST_KINDS: в соцсетях отзыв, жалоба и вопрос —
     * разные разговоры. У магазинных отзывов пусто: там всё отзыв с оценкой.
     */
    postKind: text("post_kind"),
    /** Банк ответил на отзыв в сторе. */
    answered: boolean("answered").notNull().default(false),
    /** business — бизнес-приложения банков, retail — отзывы физлиц. */
    segment: text("segment").notNull().default("business"),
    /**
     * Текст отзыва и ссылка на него в сторе. Показываются только в кабинете
     * компании, через maskPii; на публичных страницах fikrhaq — никогда.
     */
    text: text("text"),
    url: text("url"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("market_reviews_external_idx").on(t.externalId),
    index("market_reviews_company_idx").on(t.companyId, t.reviewedOn),
    index("market_reviews_bank_idx").on(t.bankName),
    index("market_reviews_segment_idx").on(t.segment, t.reviewedOn),
  ],
);

/**
 * Упоминания платёжных систем в отзывах о приложениях. Одна строка — одна
 * система в одном отзыве: отзыв про Humo и Visa считается в обеих.
 */
export const marketCardMentions = pgTable(
  "market_card_mentions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Ключ строки исходной таблицы: вместе с системой делает импорт идемпотентным. */
    externalId: text("external_id").notNull(),
    /** Слаг системы, см. CARD_SYSTEMS. */
    system: text("system").notNull(),
    /** Приложение или точка как в источнике — на случай, если компания не сопоставилась. */
    appName: text("app_name").notNull(),
    companyId: uuid("company_id").references(() => companies.id, { onDelete: "set null" }),
    source: text("source").notNull(),
    /** Слаг темы упоминания, см. CARD_THEMES. */
    theme: text("theme").notNull(),
    reviewedOn: date("reviewed_on", { mode: "string" }).notNull(),
    rating: integer("rating"),
    lang: text("lang"),
    /** positive | negative | neutral */
    sentiment: text("sentiment").notNull(),
    /** Что это за пост, см. POST_KINDS. У магазинных отзывов пусто. */
    postKind: text("post_kind"),
    answered: boolean("answered").notNull().default(false),
    /** Текст и ссылка — только для кабинета, через maskPii. */
    text: text("text"),
    url: text("url"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("market_card_mentions_key_idx").on(t.externalId, t.system),
    index("market_card_mentions_company_idx").on(t.companyId, t.reviewedOn),
    index("market_card_mentions_system_idx").on(t.system, t.reviewedOn),
  ],
);
