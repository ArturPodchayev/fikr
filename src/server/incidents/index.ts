import "server-only";
import { and, count, desc, eq, gt, gte, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import { track, type EventSource } from "@/server/analytics";
import { botT } from "@/server/bot/i18n";
import { getDb, schema } from "@/server/db";
import { safeSend } from "@/server/notify/telegram";

/** Жалоб на компанию за час, чтобы считать это всплеском (если компания не задала свой порог). */
export const DEFAULT_SPIKE_THRESHOLD = 3;
const WINDOW_MS = 60 * 60_000;
/** Инцидент закрывается, если 2 часа не было новых жалоб. */
const QUIET_MS = 2 * 60 * 60_000;

async function complaintsInLastHour(companyId: string): Promise<number> {
  const [row] = await getDb()
    .select({ n: count() })
    .from(schema.complaints)
    .where(
      and(
        eq(schema.complaints.companyId, companyId),
        isNull(schema.complaints.hiddenAt),
        gt(schema.complaints.createdAt, new Date(Date.now() - WINDOW_MS)),
      ),
    );
  return row?.n ?? 0;
}

/**
 * Вызывается после каждой новой жалобы. Если за час набралось >= порога —
 * открывает инцидент (или обновляет открытый) и шлёт алерт компании один раз.
 * Сигнал о сбое (kind=signal) открывает инцидент сразу, без порога: ему нужен
 * «у меня тоже», а алерт компании — всё равно только по порогу.
 */
export async function detectSpike(
  companyId: string,
  opts: { signal?: boolean } = {},
): Promise<{ incidentId: string; isNew: boolean } | null> {
  const db = getDb();
  const [settings] = await db
    .select({ threshold: schema.companySettings.alertThreshold })
    .from(schema.companySettings)
    .where(eq(schema.companySettings.companyId, companyId));
  const threshold = settings?.threshold ?? DEFAULT_SPIKE_THRESHOLD;

  const n = await complaintsInLastHour(companyId);
  if (n < threshold && !opts.signal) return null;

  const [open] = await db
    .select({ id: schema.incidents.id, alertedAt: schema.incidents.alertedAt })
    .from(schema.incidents)
    .where(and(eq(schema.incidents.companyId, companyId), isNull(schema.incidents.endedAt)))
    .orderBy(desc(schema.incidents.startedAt))
    .limit(1);

  let incidentId: string;
  if (open) {
    await db
      .update(schema.incidents)
      .set({ complaintCount: sql`${schema.incidents.complaintCount} + 1` })
      .where(eq(schema.incidents.id, open.id));
    incidentId = open.id;
  } else {
    const [incident] = await db
      .insert(schema.incidents)
      .values({ companyId, complaintCount: n })
      .returning({ id: schema.incidents.id });
    incidentId = incident.id;
    await track({
      name: "incident_opened",
      source: "server",
      anonId: "system",
      props: { incident_id: incidentId, company_id: companyId, complaints_last_hour: n, by_signal: Boolean(opts.signal) },
    });
  }

  if (n >= threshold && !open?.alertedAt) await alertSpike(companyId, incidentId, n);
  return { incidentId, isNew: !open };
}

async function alertSpike(companyId: string, incidentId: string, n: number): Promise<void> {
  const db = getDb();
  const chats = await db
    .selectDistinct({ chatId: schema.businessMembers.telegramChatId })
    .from(schema.businessMembers)
    .where(
      and(
        eq(schema.businessMembers.companyId, companyId),
        isNotNull(schema.businessMembers.telegramChatId),
      ),
    );
  if (!chats.length) return;
  const text = botT("ru")("alert.spike", { count: n });
  await Promise.all(chats.map((c) => (c.chatId ? safeSend(c.chatId, text) : false)));
  await db
    .update(schema.incidents)
    .set({ alertedAt: new Date() })
    .where(eq(schema.incidents.id, incidentId));
}

/** Закрывает инциденты, по которым давно тихо. Вызывается лениво при чтении. */
async function closeQuietIncidents(): Promise<void> {
  const db = getDb();
  const open = await db
    .select({ id: schema.incidents.id, companyId: schema.incidents.companyId })
    .from(schema.incidents)
    .where(isNull(schema.incidents.endedAt));
  if (!open.length) return;

  const recent = await db
    .selectDistinct({ companyId: schema.complaints.companyId })
    .from(schema.complaints)
    .where(
      and(
        inArray(schema.complaints.companyId, open.map((o) => o.companyId)),
        gt(schema.complaints.createdAt, new Date(Date.now() - QUIET_MS)),
      ),
    );
  const active = new Set(recent.map((r) => r.companyId));
  const quiet = open.filter((o) => !active.has(o.companyId)).map((o) => o.id);
  if (quiet.length) {
    await db
      .update(schema.incidents)
      .set({ endedAt: new Date() })
      .where(and(inArray(schema.incidents.id, quiet), isNull(schema.incidents.endedAt)));
  }
}

export interface ActiveIncident {
  id: string;
  companyId: string;
  companyName: string;
  complaintsLastHour: number;
  meToo: number;
  startedAt: Date;
}

/** «Что сломалось сейчас»: открытые инциденты с живыми счётчиками. */
export async function listActiveIncidents(limit = 5): Promise<ActiveIncident[]> {
  await closeQuietIncidents();
  const db = getDb();
  const since = new Date(Date.now() - WINDOW_MS);

  const rows = await db
    .select({
      id: schema.incidents.id,
      companyId: schema.incidents.companyId,
      companyName: schema.companies.name,
      startedAt: schema.incidents.startedAt,
      complaintsLastHour: sql<number>`(
        select count(*)::int from ${schema.complaints}
        where ${schema.complaints.companyId} = ${schema.incidents.companyId}
          and ${schema.complaints.hiddenAt} is null
          and ${schema.complaints.createdAt} > ${since}
      )`,
      meToo: sql<number>`(
        select count(*)::int from ${schema.meToo}
        where ${schema.meToo.incidentId} = ${schema.incidents.id}
      )`,
    })
    .from(schema.incidents)
    .innerJoin(schema.companies, eq(schema.incidents.companyId, schema.companies.id))
    .where(isNull(schema.incidents.endedAt))
    .orderBy(desc(schema.incidents.startedAt))
    .limit(limit);

  return rows.sort((a, b) => b.complaintsLastHour + b.meToo - (a.complaintsLastHour + a.meToo));
}

/** «У меня тоже». Один голос на человека; возвращает итоговое число отметившихся. */
export async function addMeToo(input: {
  incidentId: string;
  voterKey: string;
  userId?: string;
  source: EventSource;
}): Promise<{ added: boolean; total: number } | null> {
  const db = getDb();
  const [incident] = await db
    .select({ id: schema.incidents.id, companyId: schema.incidents.companyId })
    .from(schema.incidents)
    .where(eq(schema.incidents.id, input.incidentId));
  if (!incident) return null;

  const inserted = await db
    .insert(schema.meToo)
    .values({ incidentId: incident.id, voterKey: input.voterKey, userId: input.userId })
    .onConflictDoNothing()
    .returning({ id: schema.meToo.id });

  const [{ n }] = await db
    .select({ n: count() })
    .from(schema.meToo)
    .where(eq(schema.meToo.incidentId, incident.id));

  if (inserted.length) {
    await track({
      name: "me_too_clicked",
      userId: input.userId,
      anonId: input.voterKey,
      source: input.source,
      props: { incident_id: incident.id, company_id: incident.companyId, total: n },
    });
  }
  return { added: inserted.length > 0, total: n };
}


export interface SignalIncident {
  id: string;
  meToo: number;
  /** Инцидент ещё открыт (виден в «Что сломалось сейчас»). */
  active: boolean;
}

/**
 * Инцидент, к которому присоединился сигнал о сбое: инцидент компании,
 * открытый на момент сигнала (сигнал открывает его сам, если открытого не было).
 */
export async function incidentForSignal(companyId: string, createdAt: Date): Promise<SignalIncident | null> {
  const db = getDb();
  const i = schema.incidents;
  const [row] = await db
    .select({ id: i.id, endedAt: i.endedAt })
    .from(i)
    .where(
      and(
        eq(i.companyId, companyId),
        lte(i.startedAt, new Date(createdAt.getTime() + 60_000)),
        or(isNull(i.endedAt), gte(i.endedAt, createdAt)),
      ),
    )
    .orderBy(desc(i.startedAt))
    .limit(1);
  if (!row) return null;
  const [{ n }] = await db.select({ n: count() }).from(schema.meToo).where(eq(schema.meToo.incidentId, row.id));
  return { id: row.id, meToo: n, active: row.endedAt === null };
}

/** Ключи голоса человека: тот же, что ставит бот (`user:` после входа, `tg:` до него). */
export function voterKeysFor(user: { id: string; telegramId?: number | string | null }): string[] {
  return [`user:${user.id}`, ...(user.telegramId ? [`tg:${user.telegramId}`] : [])];
}

/** В каких из этих инцидентов человек уже отметился — чтобы кнопка сразу была «вы отметились». */
export async function votedIncidents(voterKeys: string[], incidentIds: string[]): Promise<Set<string>> {
  if (!voterKeys.length || !incidentIds.length) return new Set();
  const rows = await getDb()
    .select({ incidentId: schema.meToo.incidentId })
    .from(schema.meToo)
    .where(and(inArray(schema.meToo.voterKey, voterKeys), inArray(schema.meToo.incidentId, incidentIds)));
  return new Set(rows.map((r) => r.incidentId).filter((id): id is string => Boolean(id)));
}

/** Голос с сайта или из Mini App. Уже голосовал из бота — второй раз не засчитываем. */
export async function addWebMeToo(
  user: { id: string; telegramId?: number | string | null },
  incidentId: string,
  source: EventSource,
): Promise<{ added: boolean; total: number } | null> {
  const keys = voterKeysFor(user);
  if ((await votedIncidents(keys, [incidentId])).size) {
    const [{ n }] = await getDb()
      .select({ n: count() })
      .from(schema.meToo)
      .where(eq(schema.meToo.incidentId, incidentId));
    return { added: false, total: n };
  }
  return addMeToo({ incidentId, voterKey: keys[0]!, userId: user.id, source });
}
