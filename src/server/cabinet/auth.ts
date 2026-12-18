import "server-only";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { cache } from "react";
import { track } from "@/server/analytics";
import { sessionSecret } from "@/server/auth/secret";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { SESSION_TTL_SECONDS, signSession, verifySession } from "@/server/auth/tokens";
import { getDb, schema } from "@/server/db";

/**
 * Вход сотрудников компаний в кабинет: email + пароль, сессия —
 * подписанная httpOnly cookie. Права проверяются на сервере в каждой
 * странице и Server Action через getCurrentMember().
 */

export const SESSION_COOKIE = "fikr_cabinet";

export interface CabinetMember {
  id: string;
  email: string;
  name: string | null;
  role: "owner" | "agent";
  telegramChatId: number | null;
  companyId: string;
  companyName: string;
  companySlug: string;
  companyKarma: number;
}

async function loadMember(
  where: ReturnType<typeof eq>,
): Promise<{ member: CabinetMember; passwordHash: string } | null> {
  const m = schema.businessMembers;
  const [row] = await getDb()
    .select({
      id: m.id,
      email: m.email,
      name: m.name,
      role: m.role,
      telegramChatId: m.telegramChatId,
      passwordHash: m.passwordHash,
      companyId: m.companyId,
      companyName: schema.companies.name,
      companySlug: schema.companies.slug,
      companyKarma: schema.companies.karma,
    })
    .from(m)
    .innerJoin(schema.companies, eq(m.companyId, schema.companies.id))
    .where(where)
    .limit(1);
  if (!row) return null;
  const { passwordHash, ...member } = row;
  return { member, passwordHash };
}

// Хэш-приманка: при неизвестном email всё равно считаем scrypt,
// чтобы время ответа не выдавало, существует ли сотрудник.
let dummyHash: Promise<string> | undefined;

/** Проверяет email и пароль, ставит cookie сессии. */
export async function signIn(email: string, password: string): Promise<CabinetMember | null> {
  const found = await loadMember(eq(schema.businessMembers.email, email.trim().toLowerCase()));
  if (!found) {
    dummyHash ??= hashPassword("timing-equalizer");
    await verifyPassword(password, await dummyHash);
    return null;
  }
  if (!(await verifyPassword(password, found.passwordHash))) return null;
  const { member } = found;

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
    props: { company_id: member.companyId, role: member.role },
  });

  return member;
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
