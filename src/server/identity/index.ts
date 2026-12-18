import "server-only";
import { eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import type { IdentityProviderId, TelegramProfile, VerifiedIdentity } from "./types";

export * from "./types";
export { trustLevelFor, type TrustLevel } from "./trust";
import { trustLevelFor } from "./trust";
export { oneIdProvider } from "./oneid";
export { myIdProvider, type MyIdMode } from "./myid";
export { normalizePhone, telegramPhoneProvider } from "./telegram-phone";

export type User = typeof schema.users.$inferSelect;

export async function findUserByTelegramId(
  telegramId: number,
): Promise<User | undefined> {
  const [user] = await getDb()
    .select()
    .from(schema.users)
    .where(eq(schema.users.telegramId, telegramId))
    .limit(1);
  return user;
}

/**
 * Создаёт или обновляет пользователя по Telegram-профилю и записывает
 * подтверждённую личность. Общая точка для всех провайдеров.
 */
export async function registerVerifiedTelegramUser(
  profile: TelegramProfile,
  identity: VerifiedIdentity,
): Promise<{ user: User; isNew: boolean }> {
  const db = getDb();
  return db.transaction(async (tx) => {
    const now = new Date();
    const [row] = await tx
      .insert(schema.users)
      .values({
        telegramId: profile.telegramId,
        telegramUsername: profile.username,
        firstName: profile.firstName,
        lastName: profile.lastName,
        lang: profile.lang,
        phone: identity.phone,
        verifiedAt: now,
        lastSeenAt: now,
      })
      .onConflictDoUpdate({
        target: schema.users.telegramId,
        set: {
          telegramUsername: profile.username,
          firstName: profile.firstName,
          lastName: profile.lastName,
          lang: profile.lang,
          phone: identity.phone ?? sql`${schema.users.phone}`,
          verifiedAt: now,
          lastSeenAt: now,
        },
      })
      // xmax = 0 только у только что вставленной строки.
      .returning({ id: schema.users.id, inserted: sql<boolean>`(xmax = 0)` });

    await tx
      .insert(schema.identityVerifications)
      .values({
        userId: row.id,
        provider: identity.provider,
        subject: identity.subject,
        payload: identity.payload,
        verifiedAt: now,
      })
      .onConflictDoUpdate({
        target: [
          schema.identityVerifications.provider,
          schema.identityVerifications.subject,
        ],
        set: { userId: row.id, verifiedAt: now, payload: identity.payload },
      });

    await refreshTrustLevel(tx, row.id);
    const [user] = await tx
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, row.id));
    return { user, isNew: row.inserted };
  });
}

/**
 * Вход на сайт или в Mini App: тот же пользователь, что в боте (по telegram_id).
 * Профиль обновляем, язык не трогаем (он выбран в боте). Номер — только подтверждённый
 * Telegram (OIDC scope phone): тогда пользователь считается верифицированным.
 */
export async function upsertTelegramLogin(
  profile: TelegramProfile,
  verifiedPhone?: { phone: string; provider: IdentityProviderId; payload?: Record<string, unknown> },
): Promise<{ user: User; isNew: boolean }> {
  if (verifiedPhone) {
    return registerVerifiedTelegramUser(profile, {
      provider: verifiedPhone.provider,
      subject: verifiedPhone.phone,
      phone: verifiedPhone.phone,
      payload: verifiedPhone.payload,
    });
  }
  const now = new Date();
  const [row] = await getDb()
    .insert(schema.users)
    .values({
      telegramId: profile.telegramId,
      telegramUsername: profile.username,
      firstName: profile.firstName,
      lastName: profile.lastName,
      lang: profile.lang,
      lastSeenAt: now,
    })
    .onConflictDoUpdate({
      target: schema.users.telegramId,
      set: {
        telegramUsername: profile.username ?? sql`${schema.users.telegramUsername}`,
        firstName: profile.firstName ?? sql`${schema.users.firstName}`,
        lastName: profile.lastName ?? sql`${schema.users.lastName}`,
        lastSeenAt: now,
      },
    })
    .returning({ id: schema.users.id, inserted: sql<boolean>`(xmax = 0)` });
  const [user] = await getDb().select().from(schema.users).where(eq(schema.users.id, row.id));
  return { user, isNew: row.inserted };
}

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

/** Пересчёт уровня доверия по всем верификациям пользователя. */
export async function refreshTrustLevel(tx: Tx, userId: string): Promise<void> {
  const records = await tx
    .select({
      provider: schema.identityVerifications.provider,
      subject: schema.identityVerifications.subject,
      payload: schema.identityVerifications.payload,
    })
    .from(schema.identityVerifications)
    .where(eq(schema.identityVerifications.userId, userId));
  const { level, demo } = trustLevelFor(records);
  await tx.update(schema.users).set({ trustLevel: level, trustDemo: demo }).where(eq(schema.users.id, userId));
}

/** Дополнительная верификация уже известного пользователя (MyID): запись + новый уровень доверия. */
export async function addVerification(userId: string, identity: VerifiedIdentity): Promise<void> {
  await getDb().transaction(async (tx) => {
    const now = new Date();
    await tx
      .insert(schema.identityVerifications)
      .values({ userId, provider: identity.provider, subject: identity.subject, payload: identity.payload, verifiedAt: now })
      .onConflictDoUpdate({
        target: [schema.identityVerifications.provider, schema.identityVerifications.subject],
        set: { userId, verifiedAt: now, payload: identity.payload },
      });
    await tx.update(schema.users).set({ verifiedAt: now }).where(eq(schema.users.id, userId));
    await refreshTrustLevel(tx, userId);
  });
}

export async function getUserById(id: string): Promise<User | undefined> {
  const [user] = await getDb().select().from(schema.users).where(eq(schema.users.id, id)).limit(1);
  return user;
}

export async function setUserLang(userId: string, lang: string): Promise<void> {
  await getDb()
    .update(schema.users)
    .set({ lang })
    .where(eq(schema.users.id, userId));
}
