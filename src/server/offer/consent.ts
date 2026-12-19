import "server-only";
import { and, asc, eq, isNull } from "drizzle-orm";
import { track } from "@/server/analytics";
import { memberLabel } from "@/server/cabinet/auth";
import { getDb, schema } from "@/server/db";
import { OFFER_VERSION, type OfferAudience } from "./document";

/**
 * Акцепт оферты. Храним сам факт, время и редакцию: при выпуске новой
 * редакции сохранённая версия перестаёт совпадать с OFFER_VERSION, и согласие
 * спрашивается заново — у пользователя при следующем отзыве, у сотрудника
 * компании при входе в кабинет.
 */

export function accepted(version: string | null | undefined): boolean {
  return version === OFFER_VERSION;
}

/**
 * Пускать ли сотрудника в кабинет. Оферту для компаний принимает юридическое
 * лицо, а не каждый работник: если текущую редакцию принял любой сотрудник
 * компании, остальным экран акцепта не показываем. Личная запись акцепта
 * (offer_version, offer_accepted_at) остаётся у каждого — для аудита.
 */
export function cabinetOfferAccepted(member: {
  offerVersion: string | null;
  companyOfferAccepted: boolean;
}): boolean {
  return accepted(member.offerVersion) || member.companyOfferAccepted;
}

/** Текущая редакция принята пользователем. */
export async function userAccepted(userId: string): Promise<boolean> {
  const [row] = await getDb()
    .select({ version: schema.users.offerVersion })
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .limit(1);
  return accepted(row?.version);
}

async function record(audience: OfferAudience, id: string, source: "web" | "bot"): Promise<void> {
  const db = getDb();
  const now = new Date();
  if (audience === "users") {
    await db
      .update(schema.users)
      .set({ offerVersion: OFFER_VERSION, offerAcceptedAt: now })
      .where(eq(schema.users.id, id));
  } else {
    await db
      .update(schema.businessMembers)
      .set({ offerVersion: OFFER_VERSION, offerAcceptedAt: now })
      .where(eq(schema.businessMembers.id, id));
  }
  await track({
    name: "offer_accepted",
    anonId: audience === "users" ? `user:${id}` : `member:${id}`,
    source,
    props: { audience, version: OFFER_VERSION },
  });
}

/** Пользователь принял оферту для физлиц (сайт, Mini App или бот). */
export async function acceptOfferForUser(userId: string, source: "web" | "bot"): Promise<void> {
  await record("users", userId, source);
}

/** Сотрудник принял оферту для компаний при входе в кабинет. */
export async function acceptOfferForMember(memberId: string): Promise<void> {
  await record("companies", memberId, "web");
}

export interface OfferAcceptance {
  at: Date;
  /** Кто принял: сам сотрудник (mine) или коллега — тогда его подпись. */
  mine: boolean;
  by: string;
}

/**
 * Кто и когда принял текущую редакцию за компанию. Свой акцепт важнее: его и
 * показываем. Иначе берём самый ранний акцепт коллеги — им кабинет и открыт.
 */
export async function cabinetOfferAcceptance(
  memberId: string,
  companyId: string,
): Promise<OfferAcceptance | null> {
  const m = schema.businessMembers;
  const rows = await getDb()
    .select({
      id: m.id,
      at: m.offerAcceptedAt,
      name: m.name,
      email: m.email,
      telegramUserId: m.telegramUserId,
    })
    .from(m)
    .where(and(eq(m.companyId, companyId), isNull(m.revokedAt), eq(m.offerVersion, OFFER_VERSION)))
    .orderBy(asc(m.offerAcceptedAt));
  const own = rows.find((r) => r.id === memberId);
  const row = own ?? rows[0];
  if (!row?.at) return null;
  return { at: row.at, mine: Boolean(own), by: memberLabel(row) };
}
