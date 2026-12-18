import "server-only";
import { hasLocale, type Locale } from "next-intl";
import { redirect } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { getCurrentMember, type CabinetMember } from "@/server/cabinet/auth";

export function toLocale(value: unknown): Locale {
  return hasLocale(routing.locales, value) ? value : routing.defaultLocale;
}

/** Для страниц кабинета: без сессии — на страницу входа. */
export async function requireMember(locale: Locale): Promise<CabinetMember> {
  const member = await getCurrentMember();
  if (!member) return redirect({ href: "/cabinet/login", locale });
  return member;
}

/** Для Server Actions: они доступны прямым POST, поэтому проверяем сессию в каждом. */
export async function memberForAction(): Promise<CabinetMember> {
  const member = await getCurrentMember();
  if (!member) throw new Error("unauthorized");
  return member;
}
