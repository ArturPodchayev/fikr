/**
 * Догоняющее сообщение тем, кто застрял в воронке бота больше 30 минут.
 *
 *   npm run followup:stuck            — сухой прогон: кому и какой текст (ничего не шлём)
 *   npm run followup:stuck -- --send --confirm   — отправка (только по явной команде)
 *
 * Этапы: «номер без черновика» (подтвердил телефон и замолчал) и «черновик
 * без публикации». Телефоны не читаем и не печатаем, текст черновика — под маской ПДн.
 */
import { config } from "dotenv";
config({ path: ".env.local" });

/** Молчит дольше этого — догоняем. */
const STUCK_MINUTES = 30;

type Row = {
  telegramId: string;
  userId: string | null;
  lang: string | null;
  verified: boolean;
  draft: string | null;
  published: number;
  lastSeen: Date | null;
};

type Stage = "silent" | "draft";

const STAGE_LABEL: Record<Stage, string> = {
  silent: "номер без черновика",
  draft: "черновик без публикации",
};

const pad = (v: string, w: number) => (v.length > w ? `${v.slice(0, w - 1)}…` : v.padEnd(w));

async function main() {
  const argv = process.argv.slice(2);
  const send = argv.includes("--send") && argv.includes("--confirm");

  const { sql } = await import("drizzle-orm");
  const { getDb } = await import("@/server/db");
  const { maskPii } = await import("@/server/moderation/pii");
  const { botT } = await import("@/server/bot/i18n");
  type BotLang = "uz" | "ru";
  const { writeComplaintKeyboard } = await import("@/server/bot/keyboards");
  const db = getDb();

  const { rows } = await db.execute<Row>(sql`
    with sessions as (
      select nullif(regexp_replace(s.key, '^tg:', ''), '')::bigint as tg,
             nullif(coalesce(s.value->'draft'->>'text', s.value->'pending'->>'text'), '') as draft,
             s.updated_at as last_seen
        from bot_sessions s
       where s.key ~ '^tg:[0-9]+$'
    )
    select s.tg::text as "telegramId",
           u.id::text as "userId",
           u.lang as "lang",
           (u.verified_at is not null) as "verified",
           s.draft as "draft",
           (select count(*)::int from complaints c where c.author_id = u.id and not c.is_demo) as "published",
           greatest(s.last_seen, u.last_seen_at) as "lastSeen"
      from sessions s
      join users u on u.telegram_id = s.tg and not u.is_demo
     where s.tg is not null
       and u.verified_at is not null
       and greatest(s.last_seen, u.last_seen_at) < now() - interval '${sql.raw(String(STUCK_MINUTES))} minutes'
     order by "lastSeen" desc
  `);

  const targets = rows
    .map((r) => ({ ...r, published: Number(r.published ?? 0), lastSeen: r.lastSeen ? new Date(r.lastSeen) : null }))
    .filter((r) => r.published === 0)
    .map((r) => ({ ...r, stage: (r.draft ? "draft" : "silent") as Stage }));

  console.log(send ? "ОТПРАВКА\n" : `СУХОЙ ПРОГОН (ничего не отправлено), порог ${STUCK_MINUTES} мин\n`);
  console.log([pad("telegram_id", 13), pad("этап", 26), pad("язык", 5), pad("молчит с", 17), "черновик"].join(" "));
  console.log("-".repeat(110));
  for (const r of targets) {
    const draft = r.draft ? maskPii(r.draft.replace(/\s+/g, " ").trim()).text.slice(0, 32) : "—";
    const seen = r.lastSeen ? new Date(r.lastSeen.getTime() + 5 * 3_600_000).toISOString().slice(0, 16).replace("T", " ") : "—";
    console.log(
      [pad(r.telegramId, 13), pad(STAGE_LABEL[r.stage], 26), pad(r.lang ?? "uz", 5), pad(seen, 17), draft].join(" "),
    );
  }
  console.log(`\nвсего получателей: ${targets.length}`);

  console.log("\nТексты сообщений:");
  for (const stage of ["silent", "draft"] as Stage[]) {
    for (const lang of ["ru", "uz"] as BotLang[]) {
      console.log(`\n  [${STAGE_LABEL[stage]} · ${lang}]\n  ${botT(lang)(`nudge.${stage}`)}`);
    }
  }

  if (!send) {
    console.log("\nЧтобы отправить: npm run followup:stuck -- --send --confirm");
    process.exit(0);
  }

  const { safeSend } = await import("@/server/notify/telegram");
  const { track } = await import("@/server/analytics");
  let sent = 0;
  for (const r of targets) {
    const lang: BotLang = r.lang === "ru" ? "ru" : "uz";
    const t = botT(lang);
    const ok = await safeSend(Number(r.telegramId), t(`nudge.${r.stage}`), writeComplaintKeyboard(t));
    if (ok) {
      sent++;
      await track({ name: "nudge_sent", userId: r.userId ?? undefined, source: "bot", props: { stage: r.stage } });
    }
  }
  console.log(`\nотправлено: ${sent} из ${targets.length}`);
  process.exit(0);
}

void main();
