"use server";

import { refresh } from "next/cache";
import { redirect } from "@/i18n/navigation";
import { signIn, signOut } from "@/server/cabinet/auth";
import { draftReply, replyToComplaint, takeInWork } from "@/server/cabinet/complaint";
import { memberForAction, toLocale } from "./guard";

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

function complaintNumber(value: unknown): number | null {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export async function takeInWorkAction(form: FormData): Promise<void> {
  const member = await memberForAction();
  const number = complaintNumber(form.get("number"));
  if (number && (await takeInWork(member, number))) refresh();
}

export interface ReplyState {
  status?: "sent" | "error" | "tooShort";
}

const REPLY_MIN = 10;
const REPLY_MAX = 4000;

export async function replyAction(_prev: ReplyState, form: FormData): Promise<ReplyState> {
  const member = await memberForAction();
  const number = complaintNumber(form.get("number"));
  const body = String(form.get("body") ?? "").trim();
  if (!number) return { status: "error" };
  if (body.length < REPLY_MIN || body.length > REPLY_MAX) return { status: "tooShort" };
  try {
    const ok = await replyToComplaint(member, number, {
      body,
      visibility: form.get("visibility") === "private" ? "private" : "public",
      fromAiDraft: form.get("fromAiDraft") === "1",
    });
    if (!ok) return { status: "error" };
  } catch (error) {
    console.error("[cabinet] reply failed", error);
    return { status: "error" };
  }
  refresh();
  return { status: "sent" };
}

export async function draftReplyAction(
  number: number,
  locale: string,
): Promise<{ text: string; source: "llm" | "template" } | null> {
  const member = await memberForAction();
  const n = complaintNumber(number);
  return n ? draftReply(member, n, toLocale(locale)) : null;
}
