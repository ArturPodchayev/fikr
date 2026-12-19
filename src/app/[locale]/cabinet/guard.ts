import "server-only";
import { hasLocale, type Locale } from "next-intl";
import { redirect } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { getCurrentMember, type CabinetMember } from "@/server/cabinet/auth";
import { accepted } from "@/server/offer/consent";

export function toLocale(value: unknown): Locale {
  return hasLocale(routing.locales, value) ? value : routing.defaultLocale;
}

/**
 * Для страниц кабинета: без сессии — на страницу входа, без принятой оферты
 * текущей редакции — на экран акцепта. Кабинет до акцепта не открывается.
 */
export async function requireMember(locale: Locale): Promise<CabinetMember> {
  const member = await getCurrentMember();
  if (!member) return redirect({ href: "/cabinet/login", locale });
  if (!accepted(member.offerVersion)) return redirect({ href: "/cabinet/offer", locale });
  return member;
}

/** Для Server Actions: они доступны прямым POST, поэтому проверяем сессию в каждом. */
export async function memberForAction(): Promise<CabinetMember> {
  const member = await getCurrentMember();
  if (!member) throw new Error("unauthorized");
  if (!accepted(member.offerVersion)) throw new Error("offer");
  return member;
}

/** Для экрана акцепта: сессия нужна, а принятая оферта — ещё нет. */
export async function memberBeforeOffer(): Promise<CabinetMember> {
  const member = await getCurrentMember();
  if (!member) throw new Error("unauthorized");
  return member;
}
