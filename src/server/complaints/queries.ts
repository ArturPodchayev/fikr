import "server-only";
import { and, desc, eq, inArray, isNull, lt } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { SILENCE_DAYS_FOR_APPEAL } from "./overdue";

export interface UserComplaintRow {
  id: string;
  number: number;
  status: (typeof schema.complaintStatus.enumValues)[number];
  createdAt: Date;
  firstResponseAt: Date | null;
  companyName: string;
}

export async function listUserComplaints(userId: string, limit = 10): Promise<UserComplaintRow[]> {
  return getDb()
    .select({
      id: schema.complaints.id,
      number: schema.complaints.number,
      status: schema.complaints.status,
      createdAt: schema.complaints.createdAt,
      firstResponseAt: schema.complaints.firstResponseAt,
      companyName: schema.companies.name,
    })
    .from(schema.complaints)
    .innerJoin(schema.companies, eq(schema.complaints.companyId, schema.companies.id))
    .where(eq(schema.complaints.authorId, userId))
    .orderBy(desc(schema.complaints.createdAt))
    .limit(limit);
}

export interface OverdueComplaint {
  id: string;
  number: number;
  createdAt: Date;
  companyName: string;
  category: string;
}

/**
 * Жалобы автора, где компания молчит >= 3 дней и обращение ещё не предлагали.
 * Помечает их как предложенные — каждое предложение показывается один раз.
 */
export async function takeOverdueForAppeal(userId: string): Promise<OverdueComplaint[]> {
  const db = getDb();
  const cutoff = new Date(Date.now() - SILENCE_DAYS_FOR_APPEAL * 24 * 60 * 60_000);
  const rows = await db
    .select({
      id: schema.complaints.id,
      number: schema.complaints.number,
      createdAt: schema.complaints.createdAt,
      companyName: schema.companies.name,
      category: schema.categories.slug,
    })
    .from(schema.complaints)
    .innerJoin(schema.companies, eq(schema.complaints.companyId, schema.companies.id))
    .innerJoin(schema.categories, eq(schema.companies.categoryId, schema.categories.id))
    .where(
      and(
        eq(schema.complaints.authorId, userId),
        isNull(schema.complaints.firstResponseAt),
        isNull(schema.complaints.appealOfferedAt),
        isNull(schema.complaints.hiddenAt),
        inArray(schema.complaints.status, ["new", "in_progress"]),
        lt(schema.complaints.createdAt, cutoff),
      ),
    )
    .orderBy(schema.complaints.createdAt)
    .limit(3);

  if (rows.length) {
    await db
      .update(schema.complaints)
      .set({ appealOfferedAt: new Date() })
      .where(inArray(schema.complaints.id, rows.map((r) => r.id)));
  }
  return rows;
}
