import "server-only";
import { and, eq, ne } from "drizzle-orm";
import { generateRegulatorAppeal, regulatorFor, type Regulator } from "@/server/ai/appeal";
import { track, type EventSource } from "@/server/analytics";
import { botT } from "@/server/bot/i18n";
import { getDb, schema } from "@/server/db";
import { complaintUrl } from "@/lib/urls";
import { ComplaintError } from "./errors";
import { daysSince } from "./overdue";

/** Готовит и сохраняет обращение к регулятору. Только автор жалобы. */
export async function createRegulatorAppeal(input: {
  complaintId: string;
  userId: string;
  lang: "uz" | "ru";
  source: EventSource;
}): Promise<{ appealId: string; text: string; regulator: Regulator }> {
  const db = getDb();
  const [row] = await db
    .select({
      complaint: schema.complaints,
      companyName: schema.companies.name,
      category: schema.categories.slug,
    })
    .from(schema.complaints)
    .innerJoin(schema.companies, eq(schema.complaints.companyId, schema.companies.id))
    .innerJoin(schema.categories, eq(schema.companies.categoryId, schema.categories.id))
    .where(eq(schema.complaints.id, input.complaintId));
  if (!row) throw new ComplaintError("not_found");
  if (row.complaint.authorId !== input.userId) throw new ComplaintError("not_author");

  const c = row.complaint;
  const regulator = regulatorFor(row.category);
  const { text, source } = await generateRegulatorAppeal({
    lang: input.lang,
    regulatorName: botT(input.lang)(`appeal.regulator.${regulator}`),
    companyName: row.companyName,
    complaintNumber: c.number,
    complaintUrl: complaintUrl(c.number),
    body: c.body,
    createdAt: c.createdAt,
    daysSilent: daysSince(c.createdAt),
    amountUzs: c.amount ? Number(c.amount) : null,
  });

  const [appeal] = await db
    .insert(schema.regulatorAppeals)
    .values({ complaintId: c.id, text, lang: input.lang })
    .returning({ id: schema.regulatorAppeals.id });

  await track({
    name: "appeal_generated",
    userId: input.userId,
    source: input.source,
    props: { complaint_id: c.id, regulator, generated_by: source },
  });
  return { appealId: appeal.id, text, regulator };
}

/** Автор подтвердил отправку — жалоба переходит в статус escalated. */
export async function markAppealSent(input: {
  appealId: string;
  userId: string;
  source: EventSource;
}): Promise<void> {
  const db = getDb();
  const [row] = await db
    .select({ appeal: schema.regulatorAppeals, authorId: schema.complaints.authorId })
    .from(schema.regulatorAppeals)
    .innerJoin(schema.complaints, eq(schema.regulatorAppeals.complaintId, schema.complaints.id))
    .where(eq(schema.regulatorAppeals.id, input.appealId));
  if (!row) throw new ComplaintError("not_found");
  if (row.authorId !== input.userId) throw new ComplaintError("not_author");

  await db.transaction(async (tx) => {
    await tx
      .update(schema.regulatorAppeals)
      .set({ sentAt: new Date() })
      .where(eq(schema.regulatorAppeals.id, input.appealId));
    await tx
      .update(schema.complaints)
      .set({ status: "escalated", updatedAt: new Date() })
      .where(
        and(
          eq(schema.complaints.id, row.appeal.complaintId),
          // Решённую автором жалобу не переводим обратно в эскалацию.
          ne(schema.complaints.status, "resolved"),
        ),
      );
  });

  await track({
    name: "appeal_sent",
    userId: input.userId,
    source: input.source,
    props: { complaint_id: row.appeal.complaintId },
  });
}
