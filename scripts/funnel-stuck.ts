/**
 * Кто застрял в воронке бота сегодня (только чтение, ничего не меняем):
 *   npm run funnel:stuck
 *
 * Источники: bot_sessions (этап и черновик), analytics_events (bot_started),
 * users (имя и @username появляются только после подтверждения номера),
 * complaints (опубликованные отзывы). Телефоны не читаем и не печатаем,
 * текст черновика проходит через маску ПДн.
 */
import { config } from "dotenv";

config({ path: ".env.local" });

type Row = {
  telegramId: string;
  username: string | null;
  name: string | null;
  step: string | null;
  verified: boolean;
  draft: string | null;
  published: number;
  lastSeen: Date | null;
};

const STAGE = {
  phone: "номер не подтверждён",
  silent: "подтвердил, ничего не написал",
  draft: "черновик без публикации",
  published: "опубликован",
} as const;

function stageOf(r: Row): string {
  if (!r.verified) return STAGE.phone;
  if (r.published > 0) return STAGE.published;
  return r.draft ? STAGE.draft : STAGE.silent;
}

function pad(value: string, width: number): string {
  return value.length > width ? `${value.slice(0, width - 1)}…` : value.padEnd(width);
}

function hhmm(d: Date | null): string {
  if (!d) return "—";
  // Ташкент = UTC+5 круглый год.
  return new Date(d.getTime() + 5 * 60 * 60_000).toISOString().slice(11, 16);
}

async function main() {
  const { sql } = await import("drizzle-orm");
  const { getDb } = await import("@/server/db");
  const { maskPii } = await import("@/server/moderation/pii");
  const db = getDb();

  const { rows } = await db.execute<Row>(sql`
    with today as (select (now() at time zone 'Asia/Tashkent')::date as d),
    -- Все, кто сегодня трогал бота: сессия или событие bot_started.
    ids as (
      select nullif(regexp_replace(s.key, '^tg:', ''), '')::bigint as tg,
             s.value->>'step' as step,
             -- Пустой черновик (нажал «Новый отзыв» и не написал) считаем отсутствующим.
             nullif(coalesce(s.value->'draft'->>'text', s.value->'pending'->>'text'), '') as draft,
             s.updated_at as last_seen
        from bot_sessions s, today
       where s.key ~ '^tg:[0-9]+$'
         and (s.updated_at at time zone 'Asia/Tashkent')::date = today.d
      union all
      select nullif(regexp_replace(e.anon_id, '^tg:', ''), '')::bigint, null, null, max(e.created_at)
        from analytics_events e, today
       where e.name = 'bot_started' and e.anon_id ~ '^tg:[0-9]+$'
         and (e.created_at at time zone 'Asia/Tashkent')::date = today.d
       group by 1
    ),
    merged as (
      select tg,
             (array_agg(step order by last_seen desc) filter (where step is not null))[1] as step,
             (array_agg(draft order by last_seen desc) filter (where draft is not null))[1] as draft,
             max(last_seen) as last_seen
        from ids
       where tg is not null
       group by tg
    )
    select m.tg::text                                            as "telegramId",
           u.telegram_username                                   as "username",
           nullif(trim(concat_ws(' ', u.first_name, u.last_name)), '') as "name",
           m.step                                                as "step",
           (u.verified_at is not null)                           as "verified",
           m.draft                                               as "draft",
           (select count(*)::int from complaints c
             where c.author_id = u.id and not c.is_demo)         as "published",
           greatest(m.last_seen, u.last_seen_at)                 as "lastSeen"
      from merged m
      left join users u on u.telegram_id = m.tg and not u.is_demo
     order by "lastSeen" desc nulls last
  `);

  const normalized = rows.map((r) => ({ ...r, published: Number(r.published ?? 0), lastSeen: r.lastSeen ? new Date(r.lastSeen) : null }));
  const stuck = normalized.filter((r) => stageOf(r) !== STAGE.published);

  const header = [pad("telegram_id", 13), pad("@username", 18), pad("имя", 18), pad("этап", 31), pad("послед.", 8), "черновик"];
  console.log(`Бот, сегодня — застряли (${stuck.length} из ${normalized.length})\n`);
  console.log(header.join(" "));
  console.log("-".repeat(130));
  for (const r of stuck) {
    const draft = r.draft ? maskPii(r.draft.replace(/\s+/g, " ").trim()).text.slice(0, 40) : "—";
    console.log(
      [
        pad(r.telegramId, 13),
        pad(r.username ? `@${r.username}` : "—", 18),
        pad(r.name ?? "—", 18),
        pad(stageOf(r), 31),
        pad(hhmm(r.lastSeen), 8),
        draft,
      ].join(" "),
    );
  }

  // Воронка: каждый следующий этап — подмножество предыдущего.
  const started = normalized.length;
  const verified = normalized.filter((r) => r.verified).length;
  const wrote = normalized.filter((r) => r.verified && (r.draft || r.published > 0)).length;
  const published = normalized.filter((r) => r.published > 0).length;
  const share = (n: number) => (started ? ` (${Math.round((n / started) * 100)}%)` : "");
  console.log("\nВоронка за сегодня");
  console.log(`  /start . . . . . ${started}`);
  console.log(`  номер  . . . . . ${verified}${share(verified)}`);
  console.log(`  черновик/текст . ${wrote}${share(wrote)}`);
  console.log(`  опубликован  . . ${published}${share(published)}`);
  if (verified < started) console.log(`\n  Теряем на номере: ${started - verified}.`);
  if (published < wrote) console.log(`  Написали, но не опубликовали: ${wrote - published}.`);
  console.log("\nИмя и @username есть только у подтверждённых — до контакта Telegram их боту не отдаёт.");
  process.exit(0);
}

void main();
