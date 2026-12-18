import "server-only";
import { eq, sql } from "drizzle-orm";
import { track, type EventSource } from "@/server/analytics";
import { getDb, schema, type Db } from "@/server/db";
import { ComplaintError } from "./errors";
import { KARMA, karmaForRating } from "./karma";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export async function addKarma(
  tx: Tx,
  companyId: string,
  delta: number,
  reason: string,
  complaintId?: string,
): Promise<void> {
  if (!delta) return;
  await tx.insert(schema.karmaLog).values({ companyId, delta, reason, complaintId });
  await tx
    .update(schema.companies)
    .set({ karma: sql`${schema.companies.karma} + ${delta}` })
    .where(eq(schema.companies.id, companyId));
}

async function loadOwnComplaint(tx: Tx, complaintId: string, userId: string) {
  const [c] = await tx
    .select()
    .from(schema.complaints)
    .where(eq(schema.complaints.id, complaintId))
    .for("update");
  if (!c) throw new ComplaintError("not_found");
  // Ключевое правило продукта: «решено» и оценку ставит только автор.
  if (c.authorId !== userId) throw new ComplaintError("not_author");
  return c;
}

/** «Решено» / «Ещё нет». Только автор, только после ответа компании. */
export async function recordResolution(input: {
  complaintId: string;
  userId: string;
  resolved: boolean;
  source: EventSource;
}): Promise<void> {
  const company = await getDb().transaction(async (tx) => {
    const c = await loadOwnComplaint(tx, input.complaintId, input.userId);
    if (!c.firstResponseAt) throw new ComplaintError("not_answered");

    const [previous] = await tx
      .select({ resolved: schema.resolutions.resolved })
      .from(schema.resolutions)
      .where(eq(schema.resolutions.complaintId, c.id));

    await tx
      .insert(schema.resolutions)
      .values({ complaintId: c.id, resolved: input.resolved })
      .onConflictDoUpdate({
        target: schema.resolutions.complaintId,
        set: { resolved: input.resolved, updatedAt: new Date() },
      });

    await tx
      .update(schema.complaints)
      .set({
        status: input.resolved ? "resolved" : "not_resolved",
        resolvedAt: input.resolved ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(eq(schema.complaints.id, c.id));

    // Карма за решение начисляется один раз и снимается, если автор передумал.
    const wasResolved = previous?.resolved === true;
    if (input.resolved && !wasResolved) {
      await addKarma(tx, c.companyId, KARMA.resolved, "resolved", c.id);
    } else if (!input.resolved && wasResolved) {
      await addKarma(tx, c.companyId, -KARMA.resolved, "resolution_revoked", c.id);
    }
    return c.companyId;
  });

  await track({
    name: input.resolved ? "complaint_resolved" : "complaint_not_resolved",
    userId: input.userId,
    source: input.source,
    props: { complaint_id: input.complaintId, company_id: company },
  });
}

/** Оценка ответа 1–5. Только автор и только после «решено / ещё нет». */
export async function recordRating(input: {
  complaintId: string;
  userId: string;
  rating: number;
  source: EventSource;
}): Promise<void> {
  if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) {
    throw new ComplaintError("invalid_rating");
  }
  const company = await getDb().transaction(async (tx) => {
    const c = await loadOwnComplaint(tx, input.complaintId, input.userId);
    const [resolution] = await tx
      .select()
      .from(schema.resolutions)
      .where(eq(schema.resolutions.complaintId, c.id));
    if (!resolution) throw new ComplaintError("no_resolution");

    await tx
      .update(schema.resolutions)
      .set({ rating: input.rating, updatedAt: new Date() })
      .where(eq(schema.resolutions.complaintId, c.id));

    // Переоценка заменяет прошлый вклад в карму, а не суммируется.
    const delta =
      karmaForRating(input.rating) - (resolution.rating ? karmaForRating(resolution.rating) : 0);
    await addKarma(tx, c.companyId, delta, "rating", c.id);
    return c.companyId;
  });

  await track({
    name: "complaint_rated",
    userId: input.userId,
    source: input.source,
    props: { complaint_id: input.complaintId, company_id: company, rating: input.rating },
  });
}
