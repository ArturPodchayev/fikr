import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/server/db";

/**
 * «Пульс рынка» (/pulse): все банки одной сеткой и живые цифры.
 * Только боевые данные: демо (is_demo) и скрытые модерацией не считаются нигде.
 * Состояние плитки — только по отзывам, оставленным через fikrhaq:
 * переносы из открытых источников (source_name) банк через нас не получал.
 * Отзывы из сторов (market_reviews) идут только в общий счётчик и в «фон» плитки
 * числом и долей негатива; их тексты на публичных страницах не показываются.
 */

export interface PulseBank {
  id: string;
  slug: string;
  name: string;
  logoUrl: string | null;
  /** Отзывы через fikrhaq (дела). */
  cases: number;
  /** Без ответа компании и не закрыты автором. */
  open: number;
  resolved: number;
  /** Самый старый отзыв без ответа — от него тикает таймер плитки. */
  oldestOpenAt: string | null;
  lastCaseAt: string | null;
  /** Отзывы о банке в сторах и соцсетях. */
  market: number;
  marketNegative: number;
}

export interface PulseEvent {
  number: number;
  companyName: string;
  companySlug: string;
  /** Уже замаскированный текст (ПДн скрыты при сохранении). */
  text: string;
  createdAt: string;
  firstResponseAt: string | null;
  resolved: boolean;
  kind: "case" | "thanks";
}

export interface Pulse {
  banks: PulseBank[];
  events: PulseEvent[];
  /** Все проанализированные отзывы: fikrhaq + открытые источники + сторы. */
  analyzed: number;
  /** Из них оставлено на fikrhaq нашими пользователями. */
  ours: number;
  waiting: number;
  answered: number;
  resolved: number;
}

const iso = (v: unknown): string | null => (v ? new Date(v as string).toISOString() : null);

export async function getPulse(): Promise<Pulse> {
  const db = getDb();
  const [banks, market, totals, events] = await Promise.all([
    db.execute<{
      id: string;
      slug: string;
      name: string;
      logo_url: string | null;
      cases: number;
      open: number;
      resolved: number;
      oldest_open_at: string | null;
      last_case_at: string | null;
    }>(sql`
      select co.id, co.slug, co.name, co.logo_url,
        count(c.id)::int as cases,
        (count(c.id) filter (where c.first_response_at is null and c.status <> 'resolved'))::int as open,
        (count(c.id) filter (where c.status = 'resolved'))::int as resolved,
        min(c.created_at) filter (where c.first_response_at is null and c.status <> 'resolved') as oldest_open_at,
        max(c.created_at) as last_case_at
      from companies co
      join categories cat on cat.id = co.category_id and cat.slug = 'bank'
      left join complaints c on c.company_id = co.id
        and c.hidden_at is null and not c.is_demo and c.source_name is null and c.kind = 'case'
      group by co.id
    `),
    db.execute<{ company_id: string; n: number; neg: number }>(sql`
      select company_id, count(*)::int as n, (count(*) filter (where sentiment = 'negative'))::int as neg
      from market_reviews where company_id is not null group by company_id
    `),
    db.execute<{ complaints: number; market: number; ours: number; answered: number; resolved: number; waiting: number }>(sql`
      select
        (select count(*)::int from complaints where not is_demo and hidden_at is null) as complaints,
        (select count(*)::int from market_reviews) as market,
        (select count(*)::int from complaints
          where not is_demo and hidden_at is null and source_name is null and kind <> 'signal') as ours,
        (select count(*)::int from complaints
          where not is_demo and hidden_at is null and source_name is null and kind = 'case'
            and first_response_at is not null) as answered,
        (select count(*)::int from complaints
          where not is_demo and hidden_at is null and source_name is null and kind = 'case'
            and status = 'resolved') as resolved,
        (select count(*)::int from complaints
          where not is_demo and hidden_at is null and source_name is null and kind = 'case'
            and first_response_at is null and status <> 'resolved') as waiting
    `),
    db.execute<{
      number: number;
      company_name: string;
      company_slug: string;
      title: string | null;
      body: string;
      created_at: string;
      first_response_at: string | null;
      status: string;
      kind: "case" | "thanks";
    }>(sql`
      select c.number, co.name as company_name, co.slug as company_slug, c.title, c.body,
        c.created_at, c.first_response_at, c.status, c.kind
      from complaints c join companies co on co.id = c.company_id
      where c.hidden_at is null and not c.is_demo and c.source_name is null and c.kind in ('case', 'thanks')
      order by c.created_at desc
      limit 6
    `),
  ]);

  const byCompany = new Map(market.rows.map((r) => [r.company_id, r]));
  const t = totals.rows[0]!;

  const list: PulseBank[] = banks.rows.map((b) => {
    const m = byCompany.get(b.id);
    return {
      id: b.id,
      slug: b.slug,
      name: b.name,
      logoUrl: b.logo_url,
      cases: b.cases,
      open: b.open,
      resolved: b.resolved,
      oldestOpenAt: iso(b.oldest_open_at),
      lastCaseAt: iso(b.last_case_at),
      market: m?.n ?? 0,
      marketNegative: m?.neg ?? 0,
    };
  });
  // Порядок стабилен между обновлениями: по числу отзывов в сторах (меняется только при импорте), затем по имени.
  // Плитка не переезжает, когда в неё прилетает отзыв, — меняются только цвет и цифры.
  list.sort((a, b) => b.market - a.market || a.name.localeCompare(b.name));

  return {
    banks: list,
    events: events.rows.map((e) => ({
      number: e.number,
      companyName: e.company_name,
      companySlug: e.company_slug,
      text: (e.title?.trim() || e.body).slice(0, 180),
      createdAt: iso(e.created_at)!,
      firstResponseAt: iso(e.first_response_at),
      resolved: e.status === "resolved",
      kind: e.kind,
    })),
    analyzed: t.complaints + t.market,
    ours: t.ours,
    waiting: t.waiting,
    answered: t.answered,
    resolved: t.resolved,
  };
}
