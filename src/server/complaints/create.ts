import "server-only";
import { validIncidentDate } from "@/server/ai/heuristics";
import { eq } from "drizzle-orm";
import type { ComplaintKind } from "@/server/ai/complaint-kind";
import type { Classification } from "@/server/ai/types";
import { addMeToo } from "@/server/incidents";
import { track, type EventSource } from "@/server/analytics";
import { getDb, schema } from "@/server/db";
import { hasPii, maskPii } from "@/server/moderation/pii";
import { onComplaintCreated } from "./after-create";

export interface StoredFile {
  path: string;
  mimeType: string;
  sizeBytes?: number;
}

export interface NewComplaintInput {
  authorId: string;
  companyId: string;
  topicId: number | null;
  lang: "uz" | "ru";
  source: Exclude<EventSource, "server">;
  /** Текст до маски: из сообщения или распознанный из голоса */
  rawText: string;
  transcript?: string | null;
  voice?: StoredFile | null;
  photos?: StoredFile[];
  classification: Classification;
  /** signal — сигнал о сбое: в инцидент и «у меня тоже», не в ленту и не в очередь. */
  kind?: ComplaintKind;
  /** Чего хочет автор (ответ на уточнение). */
  ask?: string | null;
  /** Демо-данные: без алертов компании, детектора всплесков и аналитики. */
  isDemo?: boolean;
}

export interface CreatedComplaint {
  id: string;
  number: number;
  piiMasked: boolean;
  kind: ComplaintKind;
  /** Для сигнала: инцидент, к которому он присоединён. */
  incident?: { id: string; meToo: number } | null;
}

/**
 * Публикует жалобу: маска ПДн → запись → вложения → журнал модерации →
 * аналитика. Затем (без влияния на результат) алерт компании и детектор всплесков.
 */
export async function createComplaint(input: NewComplaintInput): Promise<CreatedComplaint> {
  const masked = maskPii(input.rawText);
  const maskedTranscript = input.transcript ? maskPii(input.transcript).text : null;
  const c = input.classification;
  const kind: ComplaintKind = input.kind ?? "case";

  const created = await getDb().transaction(async (tx) => {
    const [row] = await tx
      .insert(schema.complaints)
      .values({
        authorId: input.authorId,
        companyId: input.companyId,
        topicId: input.topicId,
        title: c.title ? maskPii(c.title).text : null,
        body: masked.text,
        lang: input.lang,
        source: input.source,
        voiceUrl: input.voice?.path ?? null,
        transcript: maskedTranscript,
        urgency: c.urgency,
        riskFlags: { ...c.riskFlags, amountUzs: c.amountUzs ?? undefined },
        amount: c.amountUzs !== null ? String(c.amountUzs) : null,
        incidentDate: validIncidentDate(c.incidentDate),
        aiConfidence: c.companyConfidence,
        kind,
        ask: input.ask ? maskPii(input.ask).text : null,
        isDemo: input.isDemo ?? false,
      })
      .returning({ id: schema.complaints.id, number: schema.complaints.number });

    const files = [
      ...(input.voice ? [{ ...input.voice, kind: "voice" as const }] : []),
      ...(input.photos ?? []).map((p) => ({ ...p, kind: "photo" as const })),
    ];
    if (files.length) {
      await tx.insert(schema.complaintAttachments).values(
        files.map((f) => ({
          complaintId: row.id,
          kind: f.kind,
          storagePath: f.path,
          mimeType: f.mimeType,
          sizeBytes: f.sizeBytes,
        })),
      );
    }

    if (hasPii(masked)) {
      await tx.insert(schema.moderationLog).values({
        complaintId: row.id,
        action: "pii_masked",
        actor: "system",
        details: masked.found,
      });
    }
    return row;
  });
  const piiMasked = hasPii(masked);
  if (input.isDemo) return { ...created, piiMasked, kind };

  await track({
    name: kind === "signal" ? "complaint_signal_created" : "complaint_created",
    userId: input.authorId,
    source: input.source,
    props: {
      complaint_id: created.id,
      company_id: input.companyId,
      topic_id: input.topicId,
      urgency: c.urgency,
      ...c.riskFlags,
      amount_uzs: c.amountUzs,
      has_voice: Boolean(input.voice),
      photos: input.photos?.length ?? 0,
      classified_by: c.source,
      company_confidence: c.companyConfidence,
      pii_masked: piiMasked,
    },
  });

  let incident: CreatedComplaint["incident"] = null;
  try {
    const incidentId = await onComplaintCreated(created.id);
    if (kind === "signal" && incidentId) {
      // Автор сигнала — первый «у меня тоже».
      const vote = await addMeToo({
        incidentId,
        voterKey: `user:${input.authorId}`,
        userId: input.authorId,
        source: input.source,
      });
      incident = { id: incidentId, meToo: vote?.total ?? 1 };
    }
  } catch (error) {
    console.error("[complaints] post-create hooks failed", error);
  }

  return { ...created, piiMasked, kind, incident };
}

export async function getComplaintById(id: string) {
  const [row] = await getDb()
    .select()
    .from(schema.complaints)
    .where(eq(schema.complaints.id, id))
    .limit(1);
  return row;
}
