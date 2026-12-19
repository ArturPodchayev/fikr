import "server-only";
import { sql } from "drizzle-orm";
import { serverEnv } from "@/env";
import { getCurrentMember } from "@/server/cabinet/auth";
import { getDb } from "@/server/db";
import { getCurrentUser } from "@/server/users/auth";

/**
 * Доступ к служебным разделам. Новых ролей в БД не заводим: суперадмины —
 * список Telegram-id в env, медиа-срез — список слагов компаний в env.
 * Нет переменной — раздел просто закрыт, а не открыт всем.
 */

function list(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

/** Telegram-id суперадминов из SUPERADMIN_TG_IDS. */
export function superadminIds(): number[] {
  return list(serverEnv().SUPERADMIN_TG_IDS)
    .map(Number)
    .filter((id) => Number.isSafeInteger(id) && id > 0);
}

/** Слаги компаний, которым открыт /media. */
export function mediaCompanySlugs(): string[] {
  return list(serverEnv().MEDIA_COMPANY_SLUGS);
}

export interface AdminViewer {
  kind: "superadmin" | "media";
  /** Как показать, кто вошёл: @username, имя или название компании. */
  label: string;
}

/** Текущий суперадмин: вошёл на сайт через Telegram и его id в списке. */
export async function currentSuperadmin(): Promise<AdminViewer | null> {
  const ids = superadminIds();
  if (!ids.length) return null;
  const user = await getCurrentUser();
  if (!user?.telegramId || !ids.includes(user.telegramId)) return null;
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ");
  return {
    kind: "superadmin",
    label: user.telegramUsername ? `@${user.telegramUsername}` : name || String(user.telegramId),
  };
}

/**
 * Кому открыт /media: суперадминам и сотрудникам компаний из MEDIA_COMPANY_SLUGS.
 * Компании ещё нет в справочнике — просто никто по этому слагу не войдёт.
 */
export async function currentMediaViewer(): Promise<AdminViewer | null> {
  const superadmin = await currentSuperadmin();
  if (superadmin) return superadmin;
  const slugs = mediaCompanySlugs();
  if (!slugs.length) return null;
  const member = await getCurrentMember();
  if (!member || !slugs.includes(member.companySlug)) return null;
  return { kind: "media", label: member.companyName };
}

/**
 * Почему не пустили: `anon` — никакой сессии нет, человека надо отправить на
 * вход и вернуть обратно; `denied` — вошёл, но не в списке; `off` — раздел
 * вообще не настроен (пустая переменная), входом делу не поможешь.
 */
export type AdminAccess =
  | { status: "ok"; viewer: AdminViewer }
  | { status: "anon" }
  | { status: "denied" }
  | { status: "off" };

/** Доступ к /admin: только суперадмины из SUPERADMIN_TG_IDS. */
export async function adminAccess(): Promise<AdminAccess> {
  if (!superadminIds().length) return { status: "off" };
  const viewer = await currentSuperadmin();
  if (viewer) return { status: "ok", viewer };
  return { status: (await getCurrentUser()) ? "denied" : "anon" };
}

/** Доступ к /media: суперадмины и сотрудники компаний из MEDIA_COMPANY_SLUGS. */
export async function mediaAccess(): Promise<AdminAccess> {
  const viewer = await currentMediaViewer();
  if (viewer) return { status: "ok", viewer };
  if (!superadminIds().length && !mediaCompanySlugs().length) return { status: "off" };
  const signedIn = (await getCurrentUser()) ?? (await getCurrentMember());
  return { status: signedIn ? "denied" : "anon" };
}

/** Есть ли такая таблица: блоки по ещё не созданным таблицам просто скрываем. */
export async function tableExists(name: string): Promise<boolean> {
  const { rows } = await getDb().execute<{ ok: boolean }>(
    sql`select to_regclass(${`public.${name}`}) is not null as ok`,
  );
  return Boolean(rows[0]?.ok);
}
