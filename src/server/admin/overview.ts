import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { getDb } from "@/server/db";
import { tableExists } from "./access";

/**
 * Данные /admin: пользователи, воронка бота, отзывы, B2B и модерация.
 * Только чтение и только агрегаты (плюс темы отзывов в модерации — их всё
 * равно видно публично). Телефоны, тексты черновиков и личные сообщения сюда
 * не попадают. Все даты считаем в Ташкенте: сутки у нас заканчиваются там.
 */

/** Сколько дней показываем в воронке и ленте отзывов. */
export const DAYS = 14;

/** Компании, по которым смотрим B2B. Порядок в таблице — этот. */
export const B2B_SLUGS = [
  "tbc-bank",
  "ipak-yoli",
  "uzum-bank",
  "alif",
  "humo",
  "visa",
  "payme",
  "click",
  "beeline-uz",
  "kun-uz",
  "imanpay",
  "iman-invest",
] as const;

async function rows<T>(query: SQL): Promise<T[]> {
  const result = await getDb().execute(query);
  return result.rows as T[];
}

const n = (value: unknown): number => Number(value ?? 0);
const date = (value: unknown): Date | null => (value ? new Date(value as string) : null);

// --- Пользователи ---------------------------------------------------------

export interface UsersSummary {
  total: number;
  /** Номер +998, подтверждённый Telegram (контакт в боте или OIDC). */
  phoneUz: number;
  able: number;
  fromBot: number;
  withComplaint: number;
  newToday: number;
  newWeek: number;
  /** Приняли оферту пользователя. */
  offerAccepted: number;
}

export async function usersSummary(): Promise<UsersSummary> {
  const [row] = await rows<Record<keyof UsersSummary, string>>(sql`
    select
      (select count(*) from users where not is_demo) as total,
      (select count(distinct v.user_id)
         from identity_verifications v join users u on u.id = v.user_id
        where not u.is_demo
          and v.provider in ('telegram_phone', 'telegram_oidc')
          and v.subject like '+998%') as "phoneUz",
      (select count(*) from users where not is_demo and trust_level = 'able') as able,
      (select count(*) from users where not is_demo and telegram_id is not null) as "fromBot",
      (select count(distinct c.author_id) from complaints c
         join users u on u.id = c.author_id
        where not c.is_demo and not u.is_demo and c.source_name is null) as "withComplaint",
      (select count(*) from users
        where not is_demo
          and (created_at at time zone 'Asia/Tashkent')::date
              = (now() at time zone 'Asia/Tashkent')::date) as "newToday",
      (select count(*) from users where not is_demo and created_at > now() - interval '7 days') as "newWeek",
      (select count(*) from users where not is_demo and offer_accepted_at is not null) as "offerAccepted"
  `);
  return {
    total: n(row?.total),
    phoneUz: n(row?.phoneUz),
    able: n(row?.able),
    fromBot: n(row?.fromBot),
    withComplaint: n(row?.withComplaint),
    newToday: n(row?.newToday),
    newWeek: n(row?.newWeek),
    offerAccepted: n(row?.offerAccepted),
  };
}

// --- Воронка бота по дням -------------------------------------------------

export interface FunnelDay {
  /** YYYY-MM-DD в Ташкенте. */
  day: string;
  /** Нажали /start. */
  started: number;
  /** Подтвердили номер (бот или Mini App). */
  signedUp: number;
  /** Текст дошёл до классификации — человек что-то написал. */
  wrote: number;
  /** Опубликовали отзыв или сигнал. */
  published: number;
  /** Новых пользователей в этот день. */
  newUsers: number;
}

/**
 * Воронка по событиям аналитики, а не по bot_sessions: сессия хранит только
 * последний шаг, и за вчера по ней ничего не восстановить.
 */
export async function botFunnel(days = DAYS): Promise<FunnelDay[]> {
  const result = await rows<Record<string, string>>(sql`
    with days as (
      select generate_series(
        (now() at time zone 'Asia/Tashkent')::date - ${days - 1}::int,
        (now() at time zone 'Asia/Tashkent')::date,
        interval '1 day'
      )::date as day
    ),
    ev as (
      select (created_at at time zone 'Asia/Tashkent')::date as day,
             name,
             coalesce(anon_id, user_id::text) as who
        from analytics_events
       where created_at > now() - interval '60 days'
    )
    select to_char(d.day, 'YYYY-MM-DD') as day,
           (select count(distinct who) from ev
             where ev.day = d.day and ev.name = 'bot_started') as started,
           (select count(distinct who) from ev
             where ev.day = d.day and ev.name = 'signup') as "signedUp",
           (select count(distinct who) from ev
             where ev.day = d.day and ev.name = 'complaint_classified') as wrote,
           (select count(distinct who) from ev
             where ev.day = d.day and ev.name in ('complaint_created', 'complaint_signal_created'))
             as published,
           (select count(*) from users u
             where not u.is_demo
               and (u.created_at at time zone 'Asia/Tashkent')::date = d.day) as "newUsers"
      from days d
     order by d.day
  `);
  return result.map((r) => ({
    day: r.day,
    started: n(r.started),
    signedUp: n(r.signedUp),
    wrote: n(r.wrote),
    published: n(r.published),
    newUsers: n(r.newUsers),
  }));
}

// --- Отзывы ---------------------------------------------------------------

export interface ReviewsSummary {
  /** Живые: автор пришёл к нам сам. */
  live: number;
  /** Перенесённые из открытых источников (source_name). */
  imported: number;
  cases: number;
  signals: number;
  thanks: number;
  answered: number;
  resolved: number;
  hidden: number;
  demo: number;
  /** Отзывов с голосом и с фото — чтобы видеть, чем люди пользуются. */
  voice: number;
  photo: number;
  byDay: { day: string; live: number; imported: number }[];
}

export async function reviewsSummary(days = DAYS): Promise<ReviewsSummary> {
  const [totals] = await rows<Record<string, string>>(sql`
    select
      count(*) filter (where source_name is null) as live,
      count(*) filter (where source_name is not null) as imported,
      count(*) filter (where kind = 'case') as cases,
      count(*) filter (where kind = 'signal') as signals,
      count(*) filter (where kind = 'thanks') as thanks,
      count(*) filter (where first_response_at is not null) as answered,
      count(*) filter (where status = 'resolved') as resolved,
      count(*) filter (where hidden_at is not null) as hidden,
      count(*) filter (where voice_url is not null) as voice,
      (select count(distinct complaint_id) from complaint_attachments where kind = 'photo') as photo,
      (select count(*) from complaints where is_demo) as demo
    from complaints
    where not is_demo
  `);

  const byDay = await rows<Record<string, string>>(sql`
    with days as (
      select generate_series(
        (now() at time zone 'Asia/Tashkent')::date - ${days - 1}::int,
        (now() at time zone 'Asia/Tashkent')::date,
        interval '1 day'
      )::date as day
    )
    select to_char(d.day, 'YYYY-MM-DD') as day,
           count(c.id) filter (where c.source_name is null) as live,
           count(c.id) filter (where c.source_name is not null) as imported
      from days d
      left join complaints c
        on not c.is_demo
       and (c.created_at at time zone 'Asia/Tashkent')::date = d.day
     group by d.day
     order by d.day
  `);

  return {
    live: n(totals?.live),
    imported: n(totals?.imported),
    cases: n(totals?.cases),
    signals: n(totals?.signals),
    thanks: n(totals?.thanks),
    answered: n(totals?.answered),
    resolved: n(totals?.resolved),
    hidden: n(totals?.hidden),
    demo: n(totals?.demo),
    voice: n(totals?.voice),
    photo: n(totals?.photo),
    byDay: byDay.map((r) => ({ day: r.day, live: n(r.live), imported: n(r.imported) })),
  };
}

// --- B2B ------------------------------------------------------------------

export interface B2BRow {
  slug: string;
  /** null — компании ещё нет в справочнике. */
  name: string | null;
  members: number;
  /** Сотрудников, которые хоть раз входили. */
  claimed: number;
  lastLogin: Date | null;
  /** Публичных ответов компании на отзывы. */
  responses: number;
  /** Отзывов о компании у нас (без демо и переносов). */
  complaints: number;
  answered: number;
}

/**
 * Сводка по компаниям-пилотам. Последний вход берём из событий
 * member_logged_in: в business_members хранится только первый (claimed_at).
 */
export async function b2bRows(slugs: readonly string[] = B2B_SLUGS): Promise<B2BRow[]> {
  const result = await rows<Record<string, string | null>>(sql`
    select s.slug as slug,
           c.name as name,
           (select count(*) from business_members m where m.company_id = c.id and not m.is_demo) as members,
           (select count(*) from business_members m
             where m.company_id = c.id and not m.is_demo and m.claimed_at is not null) as claimed,
           (select max(e.created_at) from analytics_events e
             where e.name = 'member_logged_in' and e.props->>'company_id' = c.id::text) as "lastLogin",
           (select count(*) from messages g
              join complaints k on k.id = g.complaint_id
             where k.company_id = c.id and g.author_type = 'company') as responses,
           (select count(*) from complaints k
             where k.company_id = c.id and not k.is_demo and k.source_name is null) as complaints,
           (select count(*) from complaints k
             where k.company_id = c.id and not k.is_demo and k.source_name is null
               and k.first_response_at is not null) as answered
      from unnest(${sql.param([...slugs])}::text[]) with ordinality as s(slug, ord)
      left join companies c on c.slug = s.slug
     order by s.ord
  `);
  return result.map((r) => ({
    slug: String(r.slug),
    name: r.name,
    members: n(r.members),
    claimed: n(r.claimed),
    lastLogin: date(r.lastLogin),
    responses: n(r.responses),
    complaints: n(r.complaints),
    answered: n(r.answered),
  }));
}

// --- Модерация ------------------------------------------------------------

export interface ReportRow {
  complaintNumber: number;
  companyName: string;
  reason: string;
  comment: string | null;
  createdAt: Date | null;
  hidden: boolean;
}

export interface HiddenRow {
  complaintNumber: number;
  companyName: string;
  hiddenAt: Date | null;
  /** Последнее действие журнала: кто и за что скрыл. */
  action: string | null;
  actor: string | null;
}

export interface ModerationSummary {
  openReports: number;
  reports: ReportRow[];
  hidden: HiddenRow[];
}

/** Споры и скрытые отзывы: комментарий жалобщика показываем как есть — он нужен для разбора. */
export async function moderationSummary(limit = 20): Promise<ModerationSummary> {
  const [reports, hidden] = await Promise.all([
    rows<Record<string, string | boolean | null>>(sql`
      select k.number as number, co.name as company, r.reason as reason, r.comment as comment,
             r.created_at as "createdAt", (k.hidden_at is not null) as hidden
        from moderation_reports r
        join complaints k on k.id = r.complaint_id
        join companies co on co.id = k.company_id
       where r.status = 'open'
       order by r.created_at desc
       limit ${limit}
    `),
    rows<Record<string, string | null>>(sql`
      select k.number as number, co.name as company, k.hidden_at as "hiddenAt",
             (select l.action from moderation_log l
               where l.complaint_id = k.id and l.action in ('hidden', 'restored')
               order by l.created_at desc limit 1) as action,
             (select l.actor from moderation_log l
               where l.complaint_id = k.id and l.action in ('hidden', 'restored')
               order by l.created_at desc limit 1) as actor
        from complaints k
        join companies co on co.id = k.company_id
       where k.hidden_at is not null
       order by k.hidden_at desc
       limit ${limit}
    `),
  ]);
  return {
    openReports: reports.length,
    reports: reports.map((r) => ({
      complaintNumber: n(r.number),
      companyName: String(r.company),
      reason: String(r.reason),
      comment: typeof r.comment === "string" ? r.comment : null,
      createdAt: date(r.createdAt),
      hidden: r.hidden === true,
    })),
    hidden: hidden.map((r) => ({
      complaintNumber: n(r.number),
      companyName: String(r.company),
      hiddenAt: date(r.hiddenAt),
      action: r.action,
      actor: r.actor,
    })),
  };
}

// --- Блоки по таблицам, которых может ещё не быть -------------------------

export interface OptionalBlock {
  table: string;
  rows: { label: string; value: string }[];
}

/**
 * Обратная связь кабинета и приглашения сотрудников: таблицы делает соседняя
 * ветка. Нет таблицы — блока просто нет, без ошибки.
 */
export async function optionalBlocks(): Promise<OptionalBlock[]> {
  const candidates = ["cabinet_feedback", "cabinet_invites", "cabinet_invitations", "invites"];
  const out: OptionalBlock[] = [];
  for (const table of candidates) {
    if (!(await tableExists(table))) continue;
    const result = await rows<{ total: string; last: string | null }>(
      sql`select count(*) as total, max(created_at)::text as last from ${sql.identifier(table)}`,
    );
    out.push({
      table,
      rows: [
        { label: "строк", value: String(n(result[0]?.total)) },
        { label: "последняя", value: result[0]?.last?.slice(0, 16).replace("T", " ") ?? "—" },
      ],
    });
  }
  return out;
}
