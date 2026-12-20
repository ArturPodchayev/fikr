import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { cache } from "react";
import { track } from "@/server/analytics";
import { sessionSecret } from "@/server/auth/secret";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { SESSION_TTL_SECONDS, signSession, verifySession } from "@/server/auth/tokens";
import { getDb, schema } from "@/server/db";
import { OFFER_VERSION } from "@/server/offer/document";

/**
 * Вход сотрудников компаний в кабинет. Основной путь — личное приглашение
 * (src/server/cabinet/invites.ts) и дальше вход через Telegram или ссылку на
 * почту; email + общий пароль компании остаётся запасным. Сессия — подписанная
 * httpOnly cookie. Права проверяются на сервере в каждой странице и Server
 * Action через getCurrentMember().
 */

export const SESSION_COOKIE = "fikr_cabinet";

export interface CabinetMember {
  id: string;
  /** Личная почта сотрудника. null — вошёл только через Telegram. */
  email: string | null;
  name: string | null;
  /** Как подписывать сотрудника в интерфейсе: имя, почта или Telegram. */
  displayName: string;
  role: "owner" | "agent";
  telegramChatId: number | null;
  telegramUserId: number | null;
  companyId: string;
  companyName: string;
  companySlug: string;
  companyKarma: number;
  /** Отрасль компании: по ней считается место в рейтинге и средние рынка. */
  categoryId: number;
  /** Принятая сотрудником редакция оферты для компаний. null — ещё не принимал. */
  offerVersion: string | null;
  /**
   * Текущую редакцию оферты уже принял кто-то из компании (может быть и сам
   * сотрудник). Оферту подписывает юридическое лицо, поэтому второй раз её у
   * коллег не спрашиваем; личная запись акцепта при этом остаётся у каждого.
   */
  companyOfferAccepted: boolean;
  /** Сегмент клиента, с которым работает сотрудник. null — все отзывы. */
  defaultAudience: "retail" | "business" | null;
  /** Онбординг-тур показан. null — сотрудник его ещё не видел. */
  tourSeenAt: Date | null;
}

/** Подпись сотрудника: имя, иначе почта, иначе Telegram. */
export function memberLabel(row: {
  name: string | null;
  email: string | null;
  telegramUserId: number | null;
}): string {
  return row.name ?? row.email ?? (row.telegramUserId ? `Telegram #${row.telegramUserId}` : "—");
}

async function loadMember(
  where: ReturnType<typeof eq>,
): Promise<{ member: CabinetMember; passwordHash: string | null } | null> {
  const m = schema.businessMembers;
  const [row] = await getDb()
    .select({
      id: m.id,
      email: m.email,
      name: m.name,
      role: m.role,
      telegramChatId: m.telegramChatId,
      telegramUserId: m.telegramUserId,
      passwordHash: m.passwordHash,
      companyId: m.companyId,
      companyName: schema.companies.name,
      companySlug: schema.companies.slug,
      companyKarma: schema.companies.karma,
      categoryId: schema.companies.categoryId,
      offerVersion: m.offerVersion,
      companyOfferAccepted: sql<boolean>`exists (
        select 1 from business_members o
        where o.company_id = ${m.companyId} and o.revoked_at is null
          and o.offer_version = ${OFFER_VERSION}
      )`,
      defaultAudience: m.defaultAudience,
      tourSeenAt: m.tourSeenAt,
    })
    .from(m)
    .innerJoin(schema.companies, eq(m.companyId, schema.companies.id))
    // Отозванный доступ не пускает в кабинет, даже если cookie ещё цела.
    .where(and(where, isNull(m.revokedAt)))
    .limit(1);
  if (!row) return null;
  const { passwordHash, ...rest } = row;
  return { member: { ...rest, displayName: memberLabel(rest) }, passwordHash };
}

/** Первый действующий вход компании: открытый кабинет без входа (/open/<slug>). */
export async function memberOfCompany(slug: string): Promise<CabinetMember | null> {
  const [row] = await getDb()
    .select({ id: schema.businessMembers.id })
    .from(schema.businessMembers)
    .innerJoin(schema.companies, eq(schema.companies.id, schema.businessMembers.companyId))
    .where(and(eq(schema.companies.slug, slug), isNull(schema.businessMembers.revokedAt)))
    .orderBy(schema.businessMembers.createdAt)
    .limit(1);
  return row ? memberById(row.id) : null;
}

/** Сотрудник по id, если доступ не отозван. */
export async function memberById(id: string): Promise<CabinetMember | null> {
  return (await loadMember(eq(schema.businessMembers.id, id)))?.member ?? null;
}

/**
 * Сотрудник по личному Telegram, без входа: боту нужна проверка прав там,
 * где cookie поставить нельзя — он выписывает ссылку-вход.
 */
export async function memberByTelegram(telegramUserId: number): Promise<CabinetMember | null> {
  return (await loadMember(eq(schema.businessMembers.telegramUserId, telegramUserId)))?.member ?? null;
}

// Хэш-приманка: при неизвестном email всё равно считаем scrypt,
// чтобы время ответа не выдавало, существует ли сотрудник.
let dummyHash: Promise<string> | undefined;

/** Проверяет email и пароль, ставит cookie сессии. */
export async function signIn(email: string, password: string): Promise<CabinetMember | null> {
  const found = await loadMember(eq(schema.businessMembers.email, email.trim().toLowerCase()));
  if (!found?.passwordHash) {
    dummyHash ??= hashPassword("timing-equalizer");
    await verifyPassword(password, await dummyHash);
    return null;
  }
  if (!(await verifyPassword(password, found.passwordHash))) return null;
  await startSession(found.member, "password");
  return found.member;
}

/** Вход личным аккаунтом Telegram: сотрудника заводит приглашение, здесь только вход. */
export async function signInByTelegram(telegramUserId: number): Promise<CabinetMember | null> {
  const found = await loadMember(eq(schema.businessMembers.telegramUserId, telegramUserId));
  if (!found) return null;
  await startSession(found.member, "telegram");
  return found.member;
}

/** Ставит cookie сессии сотруднику: общий путь для всех способов входа. */
export async function startSession(
  member: CabinetMember,
  via: "password" | "telegram" | "email" | "invite",
): Promise<void> {
  await markClaimed(member);
  await getDb()
    .update(schema.businessMembers)
    .set({ lastLoginAt: new Date() })
    .where(eq(schema.businessMembers.id, member.id));

  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  (await cookies()).set(SESSION_COOKIE, signSession({ memberId: member.id, expiresAt }, sessionSecret()), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });

  await track({
    name: "member_logged_in",
    anonId: `member:${member.id}`,
    source: "web",
    props: { company_id: member.companyId, role: member.role, via },
  });
}

/** Первый вход: сотрудник и компания считаются подтвердившими кабинет. */
async function markClaimed(member: CabinetMember): Promise<void> {
  const db = getDb();
  const now = new Date();
  const claimed = await db
    .update(schema.businessMembers)
    .set({ claimedAt: now })
    .where(and(eq(schema.businessMembers.id, member.id), isNull(schema.businessMembers.claimedAt)))
    .returning({ id: schema.businessMembers.id });
  if (!claimed.length) return;
  await db
    .update(schema.companies)
    .set({ claimedAt: now })
    .where(and(eq(schema.companies.id, member.companyId), isNull(schema.companies.claimedAt)));
  await track({
    name: "cabinet_claimed",
    anonId: `member:${member.id}`,
    source: "web",
    props: { company_id: member.companyId },
  });
}

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 200;

export type PasswordChange = "ok" | "wrong" | "short" | "none";

/**
 * Смена пароля аккаунта компании: нужен текущий пароль. Сессия остаётся,
 * старый пароль сразу перестаёт подходить.
 */
export async function changePassword(
  member: CabinetMember,
  current: string,
  next: string,
): Promise<PasswordChange> {
  const found = await loadMember(eq(schema.businessMembers.id, member.id));
  if (!found?.passwordHash) return "none";
  if (next.length < PASSWORD_MIN || next.length > PASSWORD_MAX) return "short";
  if (current.length > PASSWORD_MAX || !(await verifyPassword(current, found.passwordHash))) return "wrong";
  await getDb()
    .update(schema.businessMembers)
    .set({ passwordHash: await hashPassword(next) })
    .where(eq(schema.businessMembers.id, member.id));
  await track({
    name: "cabinet_password_changed",
    anonId: `member:${member.id}`,
    source: "web",
    props: { company_id: member.companyId },
  });
  return "ok";
}

export async function signOut(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}

/** Текущий сотрудник по cookie (кэш на запрос). null — не вошёл или сессия недействительна. */
export const getCurrentMember = cache(async (): Promise<CabinetMember | null> => {
  const session = verifySession((await cookies()).get(SESSION_COOKIE)?.value, sessionSecret());
  if (!session) return null;
  // Сотрудника могли удалить после входа — проверяем по БД при каждом запросе.
  const found = await loadMember(eq(schema.businessMembers.id, session.memberId));
  return found?.member ?? null;
});
