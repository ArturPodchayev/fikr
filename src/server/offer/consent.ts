import "server-only";
import { eq } from "drizzle-orm";
import { track } from "@/server/analytics";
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

/** Когда сотрудник принял оферту. Для раздела «Оферта» в настройках. */
export async function memberOfferAcceptedAt(memberId: string): Promise<Date | null> {
  const [row] = await getDb()
    .select({ at: schema.businessMembers.offerAcceptedAt })
    .from(schema.businessMembers)
    .where(eq(schema.businessMembers.id, memberId))
    .limit(1);
  return row?.at ?? null;
}
