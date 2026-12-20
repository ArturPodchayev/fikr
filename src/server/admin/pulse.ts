import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { getDb } from "@/server/db";

/**
 * Первый экран /admin: что происходит прямо сейчас. Только чтение и только
 * агрегаты; в ленте событий — имя события, канал, время и компания, без
 * props целиком (там бывают id и тексты, которым на этой странице не место).
 */

async function rows<T>(query: SQL): Promise<T[]> {
  const result = await getDb().execute(query);
  return result.rows as T[];
}

const n = (value: unknown): number => Number(value ?? 0);

/** Живой отзыв: не демо, не перенос из открытых источников. */
const LIVE = sql`not c.is_demo and c.source_name is null`;

export interface AdminPulse {
  /** Живые отзывы за последние 24 часа и за 24 часа до них. */
  day: number;
  prevDay: number;
  /** По часам за последние сутки, от старого к новому (24 значения). */
  hourly: number[];
  /** Дела без ответа компании, не скрытые и не закрытые автором. */
  waiting: number;
  /** Из них ждут дольше суток. */
  waitingLong: number;
  /** Разные авторы живых отзывов: всего и за сутки. */
  authors: number;
  authorsDay: number;
  /** Компаний, где хоть кто-то вошёл в кабинет, и сколько кабинетов заведено. */
  companiesIn: number;
  companiesTotal: number;
  /** Компаний, где вход был за последние сутки. */
  companiesInDay: number;
  /** Ответов компаний за сутки. */
  responsesDay: number;
}

export async function adminPulse(): Promise<AdminPulse> {
  const [row] = await rows<Record<string, string>>(sql`
    select
      (select count(*) from complaints c where ${LIVE} and c.created_at > now() - interval '24 hours') as day,
      (select count(*) from complaints c where ${LIVE}
         and c.created_at > now() - interval '48 hours' and c.created_at <= now() - interval '24 hours') as "prevDay",
      (select count(*) from complaints c where ${LIVE} and c.kind = 'case' and c.hidden_at is null
         and c.first_response_at is null and c.status <> 'resolved') as waiting,
      (select count(*) from complaints c where ${LIVE} and c.kind = 'case' and c.hidden_at is null
         and c.first_response_at is null and c.status <> 'resolved'
         and c.created_at < now() - interval '24 hours') as "waitingLong",
      (select count(distinct c.author_id) from complaints c where ${LIVE}) as authors,
      (select count(distinct c.author_id) from complaints c where ${LIVE}
         and c.created_at > now() - interval '24 hours') as "authorsDay",
      (select count(distinct m.company_id) from business_members m
        where not m.is_demo and m.revoked_at is null
          and (m.claimed_at is not null or exists (
            select 1 from analytics_events e
             where e.name = 'member_logged_in' and e.props->>'company_id' = m.company_id::text))) as "companiesIn",
      (select count(distinct m.company_id) from business_members m
        where not m.is_demo and m.revoked_at is null) as "companiesTotal",
      (select count(distinct e.props->>'company_id') from analytics_events e
        where e.name = 'member_logged_in' and e.created_at > now() - interval '24 hours') as "companiesInDay",
      (select count(*) from messages g where g.author_type = 'company'
         and g.created_at > now() - interval '24 hours') as "responsesDay"
  `);

  const hours = await rows<Record<string, string>>(sql`
    with h as (
      select generate_series(0, 23) as i
    )
    select h.i as i,
           (select count(*) from complaints c
             where ${LIVE}
               and c.created_at >  now() - make_interval(hours => 24 - h.i)
               and c.created_at <= now() - make_interval(hours => 23 - h.i)) as count
      from h
     order by h.i
  `);

  return {
    day: n(row?.day),
    prevDay: n(row?.prevDay),
    hourly: hours.map((r) => n(r.count)),
    waiting: n(row?.waiting),
    waitingLong: n(row?.waitingLong),
    authors: n(row?.authors),
    authorsDay: n(row?.authorsDay),
    companiesIn: n(row?.companiesIn),
    companiesTotal: n(row?.companiesTotal),
    companiesInDay: n(row?.companiesInDay),
    responsesDay: n(row?.responsesDay),
  };
}

// --- Последние события -----------------------------------------------------

/** События, которые стоит видеть в ленте, и как их назвать по-человечески. */
export const EVENT_LABELS: Record<string, string> = {
  bot_started: "Открыли бота",
  signup: "Регистрация",
  user_logged_in: "Вход на сайт",
  complaint_created: "Новый отзыв",
  complaint_signal_created: "Сигнал о сбое",
  thanks_created: "Благодарность",
  voice_transcribed: "Голосовой распознан",
  voice_transcription_failed: "Голос не распознан",
  complaint_photo_attached: "Фото к отзыву",
  complaint_screenshot_read: "Скриншот прочитан",
  me_too_clicked: "«У меня тоже»",
  response_posted: "Ответ компании",
  complaint_resolved: "Автор: решено",
  complaint_not_resolved: "Автор: ещё нет",
  complaint_rated: "Оценка ответа",
  appeal_generated: "Обращение в ЦБ",
  appeal_sent: "Обращение отправлено",
  member_logged_in: "Вход в кабинет",
  cabinet_feedback_sent: "Фидбек из кабинета",
  able_id_verified: "Able ID пройден",
  able_id_failed: "Able ID не прошёл",
  offer_accepted: "Оферта принята",
};

export interface AdminEvent {
  id: number;
  name: string;
  label: string;
  source: string | null;
  company: string | null;
  complaintNumber: number | null;
  createdAt: Date;
}

export async function recentEvents(limit = 14): Promise<AdminEvent[]> {
  const names = Object.keys(EVENT_LABELS);
  const result = await rows<Record<string, string | null>>(sql`
    select e.id as id, e.name as name, e.source as source, e.created_at as "createdAt",
           coalesce(co.name, ck.name) as company,
           k.number as "complaintNumber"
      from analytics_events e
      left join users u on u.id = e.user_id
      left join companies co
        on (e.props->>'company_id') ~ '^[0-9a-f-]{36}$' and co.id = (e.props->>'company_id')::uuid
      left join complaints k
        on (e.props->>'complaint_id') ~ '^[0-9a-f-]{36}$' and k.id = (e.props->>'complaint_id')::uuid
      left join companies ck on ck.id = k.company_id
     where e.name in (select unnest(${sql.param(names)}::text[]))
       and coalesce(u.is_demo, false) = false
       and coalesce(k.is_demo, false) = false
     order by e.created_at desc
     limit ${limit}
  `);
  return result.map((r) => ({
    id: n(r.id),
    name: String(r.name),
    label: EVENT_LABELS[String(r.name)] ?? String(r.name),
    source: r.source,
    company: r.company,
    complaintNumber: r.complaintNumber ? n(r.complaintNumber) : null,
    createdAt: new Date(String(r.createdAt)),
  }));
}

// --- Последние отзывы ------------------------------------------------------

export interface AdminReview {
  number: number;
  company: string;
  companySlug: string;
  title: string | null;
  createdAt: Date;
  answered: boolean;
  resolved: boolean;
  hidden: boolean;
}

/** Последние живые отзывы: их и так видно на сайте, текста здесь нет — только тема. */
export async function recentReviews(limit = 8): Promise<AdminReview[]> {
  const result = await rows<Record<string, string | boolean | null>>(sql`
    select c.number as number, co.name as company, co.slug as "companySlug",
           c.title as title, c.created_at as "createdAt",
           c.first_response_at is not null as answered,
           c.status = 'resolved' as resolved,
           c.hidden_at is not null as hidden
      from complaints c
      join companies co on co.id = c.company_id
     where ${LIVE}
     order by c.created_at desc
     limit ${limit}
  `);
  return result.map((r) => ({
    number: n(r.number),
    company: String(r.company),
    companySlug: String(r.companySlug),
    title: (r.title as string | null) ?? null,
    createdAt: new Date(String(r.createdAt)),
    answered: Boolean(r.answered),
    resolved: Boolean(r.resolved),
    hidden: Boolean(r.hidden),
  }));
}
