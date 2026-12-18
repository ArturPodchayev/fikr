import "server-only";
import { desc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import type { ComplaintStatus } from "@/server/public/complaints";

export interface MyComplaintMessage {
  id: string;
  body: string;
  visibility: "public" | "private";
  authorType: "user" | "company" | "system";
  createdAt: Date;
}

export interface MyComplaint {
  id: string;
  number: number;
  title: string | null;
  body: string;
  status: ComplaintStatus;
  createdAt: Date;
  firstResponseAt: Date | null;
  companyName: string;
  companySlug: string;
  resolution: { resolved: boolean; rating: number | null } | null;
  /** Ответы компании (включая личные — их видит только автор) и уточнения автора. */
  messages: MyComplaintMessage[];
}

/** Жалобы автора с ответами банков — те же данные, что в «Мои жалобы» бота. */
export async function listMyComplaints(userId: string, limit = 50): Promise<MyComplaint[]> {
  const db = getDb();
  const c = schema.complaints;
  const rows = await db
    .select({
      id: c.id,
      number: c.number,
      title: c.title,
      body: c.body,
      status: c.status,
      createdAt: c.createdAt,
      firstResponseAt: c.firstResponseAt,
      companyName: schema.companies.name,
      companySlug: schema.companies.slug,
      resolved: schema.resolutions.resolved,
      rating: schema.resolutions.rating,
    })
    .from(c)
    .innerJoin(schema.companies, eq(c.companyId, schema.companies.id))
    .leftJoin(schema.resolutions, eq(schema.resolutions.complaintId, c.id))
    .where(eq(c.authorId, userId))
    .orderBy(desc(c.createdAt))
    .limit(limit);
  if (!rows.length) return [];

  const messages = await db
    .select({
      id: schema.messages.id,
      complaintId: schema.messages.complaintId,
      body: schema.messages.body,
      visibility: schema.messages.visibility,
      authorType: schema.messages.authorType,
      createdAt: schema.messages.createdAt,
    })
    .from(schema.messages)
    .where(inArray(schema.messages.complaintId, rows.map((r) => r.id)))
    .orderBy(schema.messages.createdAt);

  return rows.map(({ resolved, rating, ...r }) => ({
    ...r,
    resolution: resolved === null ? null : { resolved, rating },
    messages: messages
      .filter((m) => m.complaintId === r.id)
      .map((m) => ({
        id: m.id,
        body: m.body,
        visibility: m.visibility,
        authorType: m.authorType,
        createdAt: m.createdAt,
      })),
  }));
}
