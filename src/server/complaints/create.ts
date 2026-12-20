import "server-only";
import { validIncidentDate } from "@/server/ai/heuristics";
import { and, desc, eq } from "drizzle-orm";
import type { ComplaintKind } from "@/server/ai/complaint-kind";
import type { Classification } from "@/server/ai/types";
import { addMeToo } from "@/server/incidents";
import { track, type EventSource } from "@/server/analytics";
import type { CardSystem } from "@/server/cabinet/market-metrics";
import { getDb, schema } from "@/server/db";
import { hasPii, maskPii } from "@/server/moderation/pii";
import { onComplaintCreated } from "./after-create";
import { addKarma } from "./resolution";
import { KARMA_THANKS, thanksCounts } from "./thanks";

/** Причина в karma_log для благодарностей — по ней считаем недельный лимит. */
export const THANKS_REASON = "thanks";

export interface StoredFile {
  path: string;
  mimeType: string;
  sizeBytes?: number;
  /** Картинка сохранена с закрашенными ПДн. */
  redacted?: boolean;
  /** Факты, прочитанные со скриншота. */
  facts?: { amount: number | null; currency: string | null; date: string | null; company: string | null } | null;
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
  /** Перенос из открытого источника: автора у нас нет, компанию не дёргаем, в аналитику не пишем. */
  publicSource?: { name: string; url: string } | null;
  /**
   * Отзыв про карту: companyId — банк-эмитент, здесь — платёжная система.
   * Ложится продуктом банка (products.name = система), см. src/server/cards/issuer.ts.
   */
  cardSystem?: CardSystem | null;
}

export interface CreatedComplaint {
  id: string;
  number: number;
  piiMasked: boolean;
  kind: ComplaintKind;
  /** Для благодарности: засчитана ли она в карму компании. */
  thanksCounted?: boolean;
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
  let thanksCounted = false;

  const created = await getDb().transaction(async (tx) => {
    const productId = input.cardSystem ? await cardProduct(tx, input.companyId, input.cardSystem) : null;
    const [row] = await tx
      .insert(schema.complaints)
      .values({
        authorId: input.authorId,
        companyId: input.companyId,
        productId,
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
        audience: c.audience,
        ask: input.ask ? maskPii(input.ask).text : null,
        isDemo: input.isDemo ?? false,
        sourceName: input.publicSource?.name ?? null,
        sourceUrl: input.publicSource?.url ?? null,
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
          redacted: f.redacted ?? false,
          facts: f.facts ?? null,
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
    // Благодарность в карму — только проверяемая: подтверждённый автор, не чаще раза в неделю
    // на компанию. Остальные видны людям, но цифры компании не двигают.
    if (kind === "thanks") {
      const [author] = await tx
        .select({ trustLevel: schema.users.trustLevel })
        .from(schema.users)
        .where(eq(schema.users.id, input.authorId));
      const [last] = await tx
        .select({ createdAt: schema.karmaLog.createdAt })
        .from(schema.karmaLog)
        .innerJoin(schema.complaints, eq(schema.karmaLog.complaintId, schema.complaints.id))
        .where(
          and(
            eq(schema.karmaLog.companyId, input.companyId),
            eq(schema.karmaLog.reason, THANKS_REASON),
            eq(schema.complaints.authorId, input.authorId),
          ),
        )
        .orderBy(desc(schema.karmaLog.createdAt))
        .limit(1);
      thanksCounted = thanksCounts({
        trustLevel: author?.trustLevel ?? "telegram",
        lastThanksAt: last?.createdAt ?? null,
      });
      if (thanksCounted) {
        await addKarma(tx, input.companyId, KARMA_THANKS, THANKS_REASON, row.id);
      }
    }
    return row;
  });
  const piiMasked = hasPii(masked);
  // Импорт из открытого источника ведёт себя как демо: ни алертов компании,
  // ни детектора всплесков, ни событий аналитики — это не действие пользователя.
  if (input.isDemo || input.publicSource) return { ...created, piiMasked, kind, thanksCounted };

  await track({
    name:
      kind === "signal"
        ? "complaint_signal_created"
        : kind === "thanks"
          ? "thanks_created"
          : "complaint_created",
    userId: input.authorId,
    source: input.source,
    props: {
      complaint_id: created.id,
      company_id: input.companyId,
      topic_id: input.topicId,
      card_system: input.cardSystem ?? null,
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

  return { ...created, piiMasked, kind, thanksCounted, incident };
}

export async function getComplaintById(id: string) {
  const [row] = await getDb()
    .select()
    .from(schema.complaints)
    .where(eq(schema.complaints.id, id))
    .limit(1);
  return row;
}

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

/** Продукт «карта системы X» у банка: находим или заводим. Уникального индекса нет — ищем сначала. */
async function cardProduct(tx: Tx, companyId: string, system: CardSystem): Promise<string> {
  const [found] = await tx
    .select({ id: schema.products.id })
    .from(schema.products)
    .where(and(eq(schema.products.companyId, companyId), eq(schema.products.name, system)))
    .limit(1);
  if (found) return found.id;
  const [made] = await tx
    .insert(schema.products)
    .values({ companyId, name: system })
    .returning({ id: schema.products.id });
  return made.id;
}
