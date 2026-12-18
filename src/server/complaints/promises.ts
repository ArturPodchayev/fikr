import "server-only";
import { and, asc, eq, isNotNull, isNull, lt } from "drizzle-orm";
import { tashkentToday } from "@/server/ai/heuristics";
import { track, type EventSource } from "@/server/analytics";
import { getDb, schema } from "@/server/db";

/**
 * «Держит слово»: компания назвала срок в ответе (messages.promised_until).
 * Срок вышел — спрашиваем автора «Выполнили?». Отвечает только автор.
 */

const m = schema.messages;
const c = schema.complaints;

export interface DuePromise {
  messageId: string;
  complaintId: string;
  number: number;
  companyName: string;
  promisedUntil: string;
}

/** Обещания по жалобам автора, срок которых вышел, а ответа «Выполнили?» ещё нет. */
export async function listDuePromises(userId: string, today: string = tashkentToday()): Promise<DuePromise[]> {
  const rows = await getDb()
    .select({
      messageId: m.id,
      complaintId: c.id,
      number: c.number,
      companyName: schema.companies.name,
      promisedUntil: m.promisedUntil,
    })
    .from(m)
    .innerJoin(c, eq(m.complaintId, c.id))
    .innerJoin(schema.companies, eq(c.companyId, schema.companies.id))
    .where(
      and(
        eq(c.authorId, userId),
        isNull(c.hiddenAt),
        eq(m.authorType, "company"),
        isNotNull(m.promisedUntil),
        lt(m.promisedUntil, today),
        isNull(m.promiseKept),
      ),
    )
    .orderBy(asc(m.promisedUntil))
    .limit(5);
  return rows.map((r) => ({ ...r, promisedUntil: r.promisedUntil! }));
}

export type PromiseAnswer =
  | { ok: true; companyName: string; number: number }
  | { ok: false; reason: "not_found" | "not_author" };

export async function answerPromise(input: {
  userId: string;
  messageId: string;
  kept: boolean;
  source: EventSource;
}): Promise<PromiseAnswer> {
  const db = getDb();
  const [row] = await db
    .select({
      complaintId: c.id,
      authorId: c.authorId,
      companyId: c.companyId,
      number: c.number,
      companyName: schema.companies.name,
      promisedUntil: m.promisedUntil,
    })
    .from(m)
    .innerJoin(c, eq(m.complaintId, c.id))
    .innerJoin(schema.companies, eq(c.companyId, schema.companies.id))
    .where(and(eq(m.id, input.messageId), eq(m.authorType, "company")));
  if (!row?.promisedUntil) return { ok: false, reason: "not_found" };
  if (row.authorId !== input.userId) return { ok: false, reason: "not_author" };

  await db
    .update(m)
    .set({ promiseKept: input.kept, promiseAnsweredAt: new Date() })
    .where(eq(m.id, input.messageId));
  await track({
    name: input.kept ? "promise_kept" : "promise_broken",
    userId: input.userId,
    source: input.source,
    props: {
      complaint_id: row.complaintId,
      company_id: row.companyId,
      message_id: input.messageId,
      promised_until: row.promisedUntil,
    },
  });
  return { ok: true, companyName: row.companyName, number: row.number };
}
