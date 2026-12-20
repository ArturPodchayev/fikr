import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { Audience } from "@/server/ai/audience";
import { track } from "@/server/analytics";
import { appUrl } from "@/lib/urls";
import { getDb, schema } from "@/server/db";
import { memberLabel, type CabinetMember } from "./auth";

/**
 * Персональные доступы в кабинет: у каждого сотрудника свой аккаунт.
 * Доступ выдаётся одноразовой ссылкой-приглашением на 72 часа; по ней сотрудник
 * заводит личный вход — Telegram или почта. Общий пароль компании остаётся
 * запасным и живёт отдельно (business_members.password_hash).
 *
 * В БД лежит только sha256 от токена: саму ссылку нельзя восстановить из базы.
 */

export const INVITE_TTL_HOURS = 72;

/**
 * Кабинет — один аккаунт на компанию: логин <slug>@cabinet.fikr.uz и пароль.
 * Личные приглашения выключены: ссылки не выписываются и не принимаются.
 * Код оставлен — включить обратно одной строкой.
 */
export const INVITES_ENABLED = false;
export type MemberRole = "owner" | "agent";

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function newToken(): string {
  return randomBytes(24).toString("base64url");
}

export function inviteUrl(token: string, locale: "uz" | "ru" = "uz"): string {
  return `${appUrl()}${locale === "ru" ? "/ru" : ""}/cabinet/join/${token}`;
}

export interface CreatedInvite {
  id: string;
  token: string;
  url: string;
  expiresAt: Date;
}

/** Выписывает n приглашений в компанию. Ссылки возвращаются один раз — здесь. */
export async function createInvites(
  companyId: string,
  options: { count?: number; role?: MemberRole; createdBy?: string | null } = {},
): Promise<CreatedInvite[]> {
  const count = Math.min(Math.max(options.count ?? 1, 1), 20);
  const expiresAt = new Date(Date.now() + INVITE_TTL_HOURS * 60 * 60 * 1000);
  const tokens = Array.from({ length: count }, newToken);
  const rows = await getDb()
    .insert(schema.cabinetInvites)
    .values(
      tokens.map((token) => ({
        companyId,
        tokenHash: hashToken(token),
        role: options.role ?? ("agent" as MemberRole),
        createdBy: options.createdBy ?? null,
        expiresAt,
      })),
    )
    .returning({ id: schema.cabinetInvites.id });

  await track({
    name: "cabinet_invite_created",
    anonId: options.createdBy ? `member:${options.createdBy}` : `company:${companyId}`,
    source: options.createdBy ? "web" : "server",
    props: { company_id: companyId, n: count, role: options.role ?? "agent" },
  });

  return rows.map((row, i) => ({
    id: row.id,
    token: tokens[i],
    url: inviteUrl(tokens[i]),
    expiresAt,
  }));
}

export interface OpenInvite {
  id: string;
  companyId: string;
  companyName: string;
  companySlug: string;
  role: MemberRole;
  expiresAt: Date;
}

/** Действующее приглашение по токену: не принято, не отозвано, не просрочено. */
export async function findInvite(token: string): Promise<OpenInvite | null> {
  if (!token || token.length > 128) return null;
  const inv = schema.cabinetInvites;
  const [row] = await getDb()
    .select({
      id: inv.id,
      companyId: inv.companyId,
      companyName: schema.companies.name,
      companySlug: schema.companies.slug,
      role: inv.role,
      expiresAt: inv.expiresAt,
    })
    .from(inv)
    .innerJoin(schema.companies, eq(inv.companyId, schema.companies.id))
    .where(
      and(
        eq(inv.tokenHash, hashToken(token)),
        isNull(inv.acceptedAt),
        isNull(inv.revokedAt),
        sql`${inv.expiresAt} > now()`,
      ),
    )
    .limit(1);
  return row ?? null;
}

export type AcceptError = "invite" | "telegramTaken" | "emailTaken";

/**
 * Закрывает приглашение новым сотрудником. Приглашение гасится тем же запросом
 * (where accepted_at is null), поэтому по одной ссылке войдёт только один.
 */
export type Accepted = { ok: true; memberId: string; companyId: string } | { ok: false; error: AcceptError };

async function accept(
  token: string,
  member: { email?: string | null; name?: string | null; telegramUserId?: number | null },
): Promise<Accepted> {
  if (!INVITES_ENABLED) return { ok: false, error: "invite" };
  const invite = await findInvite(token);
  if (!invite) return { ok: false, error: "invite" };
  const db = getDb();

  if (member.telegramUserId) {
    const [taken] = await db
      .select({ id: schema.businessMembers.id })
      .from(schema.businessMembers)
      .where(eq(schema.businessMembers.telegramUserId, member.telegramUserId))
      .limit(1);
    if (taken) return { ok: false, error: "telegramTaken" };
  }
  if (member.email) {
    const [taken] = await db
      .select({ id: schema.businessMembers.id })
      .from(schema.businessMembers)
      .where(eq(schema.businessMembers.email, member.email))
      .limit(1);
    if (taken) return { ok: false, error: "emailTaken" };
  }

  // Гасим приглашение и заводим сотрудника одной транзакцией. Гасим первым:
  // проиграв гонку, нового сотрудника не заводим. Упадёт вставка — откатится и
  // гашение: иначе человек остаётся и без аккаунта, и без живой ссылки.
  const created = await db.transaction(async (tx) => {
    const claimed = await tx
      .update(schema.cabinetInvites)
      .set({ acceptedAt: new Date() })
      .where(and(eq(schema.cabinetInvites.id, invite.id), isNull(schema.cabinetInvites.acceptedAt)))
      .returning({ id: schema.cabinetInvites.id });
    if (!claimed.length) return null;

    const [row] = await tx
      .insert(schema.businessMembers)
      .values({
        companyId: invite.companyId,
        email: member.email ?? null,
        name: member.name ?? null,
        telegramUserId: member.telegramUserId ?? null,
        role: invite.role,
      })
      .returning({ id: schema.businessMembers.id });

    await tx
      .update(schema.cabinetInvites)
      .set({ memberId: row.id })
      .where(eq(schema.cabinetInvites.id, invite.id));
    return row;
  });
  if (!created) return { ok: false, error: "invite" };

  await track({
    name: "cabinet_invite_accepted",
    anonId: `member:${created.id}`,
    source: "web",
    props: {
      company_id: invite.companyId,
      role: invite.role,
      via: member.telegramUserId ? "telegram" : "email",
    },
  });
  return { ok: true, memberId: created.id, companyId: invite.companyId };
}

/**
 * Откат приёма приглашения: сотрудника заводим, а войти ему нечем (письмо не
 * ушло). Удаляем аккаунт и возвращаем ссылку в строй, чтобы не выписывать новую.
 */
export async function rollbackAccept(memberId: string): Promise<void> {
  const db = getDb();
  await db
    .update(schema.cabinetInvites)
    .set({ acceptedAt: null, memberId: null })
    .where(eq(schema.cabinetInvites.memberId, memberId));
  await db.delete(schema.businessMembers).where(eq(schema.businessMembers.id, memberId));
}

export function acceptWithTelegram(
  token: string,
  profile: { telegramUserId: number; name: string | null },
): Promise<Accepted> {
  return accept(token, { telegramUserId: profile.telegramUserId, name: profile.name });
}

export function acceptWithEmail(
  token: string,
  profile: { email: string; name: string | null },
): Promise<Accepted> {
  return accept(token, { email: profile.email, name: profile.name });
}

// ---------------------------------------------------------------- команда

export interface TeamMember {
  id: string;
  displayName: string;
  email: string | null;
  role: MemberRole;
  hasTelegram: boolean;
  /** Есть общий пароль компании: такой вход считаем запасным. */
  hasPassword: boolean;
  lastLoginAt: Date | null;
  claimedAt: Date | null;
  createdAt: Date;
  /** Сегмент сотрудника: с ним открывается кабинет и по нему приходят алерты. */
  defaultAudience: Audience | null;
  /** Сам себя сотрудник отозвать не может. */
  isSelf: boolean;
}

export async function listTeam(member: CabinetMember): Promise<TeamMember[]> {
  const m = schema.businessMembers;
  const rows = await getDb()
    .select({
      id: m.id,
      name: m.name,
      email: m.email,
      role: m.role,
      telegramUserId: m.telegramUserId,
      passwordHash: m.passwordHash,
      lastLoginAt: m.lastLoginAt,
      claimedAt: m.claimedAt,
      createdAt: m.createdAt,
      defaultAudience: m.defaultAudience,
    })
    .from(m)
    .where(and(eq(m.companyId, member.companyId), isNull(m.revokedAt)))
    .orderBy(desc(m.createdAt));
  return rows.map((row) => ({
    id: row.id,
    displayName: memberLabel(row),
    email: row.email,
    role: row.role,
    hasTelegram: row.telegramUserId !== null,
    hasPassword: row.passwordHash !== null,
    lastLoginAt: row.lastLoginAt,
    claimedAt: row.claimedAt,
    createdAt: row.createdAt,
    defaultAudience: row.defaultAudience,
    isSelf: row.id === member.id,
  }));
}

export interface PendingInvite {
  id: string;
  role: MemberRole;
  expiresAt: Date;
  createdAt: Date;
}

/** Невыбранные приглашения компании: ссылку показываем только сразу после выписки. */
export async function listInvites(companyId: string): Promise<PendingInvite[]> {
  const inv = schema.cabinetInvites;
  return getDb()
    .select({ id: inv.id, role: inv.role, expiresAt: inv.expiresAt, createdAt: inv.createdAt })
    .from(inv)
    .where(
      and(
        eq(inv.companyId, companyId),
        isNull(inv.acceptedAt),
        isNull(inv.revokedAt),
        sql`${inv.expiresAt} > now()`,
      ),
    )
    .orderBy(desc(inv.createdAt));
}

/** Отзыв доступа сотрудника: сессия перестаёт действовать при следующем запросе. */
/**
 * Блок сотрудника: отзывы какого сегмента он разбирает. Свой блок меняет сам,
 * чужой — только администратор. null — сотрудник работает со всеми отзывами.
 */
export async function setMemberAudience(
  member: CabinetMember,
  memberId: string,
  audience: Audience | null,
): Promise<boolean> {
  if (memberId !== member.id && member.role !== "owner") return false;
  const m = schema.businessMembers;
  const saved = await getDb()
    .update(m)
    .set({ defaultAudience: audience })
    .where(and(eq(m.id, memberId), eq(m.companyId, member.companyId), isNull(m.revokedAt)))
    .returning({ id: m.id });
  if (!saved.length) return false;
  await track({
    name: "cabinet_member_audience_set",
    anonId: `member:${member.id}`,
    source: "web",
    props: { company_id: member.companyId, member_id: memberId, audience: audience ?? "all" },
  });
  return true;
}

export async function revokeMember(member: CabinetMember, memberId: string): Promise<boolean> {
  if (member.role !== "owner" || memberId === member.id) return false;
  const m = schema.businessMembers;
  const revoked = await getDb()
    .update(m)
    .set({ revokedAt: new Date() })
    .where(and(eq(m.id, memberId), eq(m.companyId, member.companyId), isNull(m.revokedAt)))
    .returning({ id: m.id });
  if (!revoked.length) return false;
  await track({
    name: "cabinet_member_revoked",
    anonId: `member:${member.id}`,
    source: "web",
    props: { company_id: member.companyId, member_id: memberId },
  });
  return true;
}

/** Отзыв неиспользованного приглашения. */
export async function revokeInvite(member: CabinetMember, inviteId: string): Promise<boolean> {
  if (member.role !== "owner") return false;
  const inv = schema.cabinetInvites;
  const revoked = await getDb()
    .update(inv)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(inv.id, inviteId),
        eq(inv.companyId, member.companyId),
        isNull(inv.acceptedAt),
        isNull(inv.revokedAt),
      ),
    )
    .returning({ id: inv.id });
  return revoked.length > 0;
}
