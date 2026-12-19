"use server";

import { safeNextPath } from "@/lib/next-path";
import { memberById } from "@/server/cabinet/auth";
import { acceptWithEmail, rollbackAccept, type AcceptError } from "@/server/cabinet/invites";
import { sendLoginLink, sendTo } from "@/server/cabinet/login-links";
import { toLocale } from "./guard";

/**
 * Действия без сессии: вход по ссылке на почту и приём приглашения почтой.
 * Остальные действия кабинета — в actions.ts, они требуют сотрудника.
 */

const MAX = 200;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function email(form: FormData): string | null {
  const value = String(form.get("email") ?? "").trim().toLowerCase();
  return value.length <= MAX && EMAIL.test(value) ? value : null;
}

export interface MagicState {
  status?: "sent" | "failed" | "unavailable" | "invalid";
  email?: string;
}

/** Страница входа: «пришлите ссылку на почту». */
export async function magicLinkAction(_prev: MagicState, form: FormData): Promise<MagicState> {
  const address = email(form);
  const locale = toLocale(form.get("locale"));
  if (!address) return { status: "invalid", email: String(form.get("email") ?? "") };
  // Возврат на страницу, с которой завернули на вход (/media и другие служебные).
  const next = safeNextPath(String(form.get("next") ?? ""), "");
  const result = await sendLoginLink(address, locale, next);
  return { status: result, email: address };
}

export interface JoinState {
  status?: "sent";
  error?: AcceptError | "failed" | "invalid";
  email?: string;
}

/** Приём приглашения почтой: заводим сотрудника и шлём ему ссылку-вход. */
export async function joinEmailAction(_prev: JoinState, form: FormData): Promise<JoinState> {
  const token = String(form.get("token") ?? "");
  const address = email(form);
  const name = String(form.get("name") ?? "").trim().slice(0, MAX) || null;
  const locale = toLocale(form.get("locale"));
  if (!address) return { error: "invalid", email: String(form.get("email") ?? "") };

  const result = await acceptWithEmail(token, { email: address, name });
  if (!result.ok) return { error: result.error, email: address };

  const member = await memberById(result.memberId);
  if (!member) return { error: "failed", email: address };
  const sent = await sendTo(member.id, address, member.companyName, locale);
  if (sent !== "sent") {
    // Войти сотруднику нечем: откатываем приём, ссылка снова в строю.
    await rollbackAccept(member.id);
    return { error: "failed", email: address };
  }
  return { status: "sent", email: address };
}
