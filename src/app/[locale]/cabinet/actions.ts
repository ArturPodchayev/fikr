"use server";

import { redirect } from "@/i18n/navigation";
import { signIn, signOut } from "@/server/cabinet/auth";
import { toLocale } from "./guard";

/**
 * Server Actions кабинета. Тонкий слой: проверка сессии и входных данных,
 * бизнес-логика — в src/server/cabinet/* и src/server/complaints/*.
 */

export interface LoginState {
  error?: "invalid";
  email?: string;
}

export async function loginAction(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const locale = toLocale(form.get("locale"));
  if (!email || !password || email.length > 200 || password.length > 200) {
    return { error: "invalid", email };
  }
  const member = await signIn(email, password);
  if (!member) return { error: "invalid", email };
  return redirect({ href: "/cabinet", locale });
}

export async function logoutAction(form: FormData): Promise<void> {
  await signOut();
  redirect({ href: "/cabinet/login", locale: toLocale(form.get("locale")) });
}
