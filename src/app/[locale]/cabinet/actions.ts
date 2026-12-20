"use server";

import { refresh } from "next/cache";
import { redirect as nextRedirect } from "next/navigation";
import { safeNextPath } from "@/lib/next-path";
import { redirect } from "@/i18n/navigation";
import { changePassword, signIn, signOut } from "@/server/cabinet/auth";
import {
  checkDraft,
  disputeReplyLabel,
  draftReply,
  replyToComplaint,
  takeInWork,
  type DraftCheck,
} from "@/server/cabinet/complaint";
import { isAudience } from "@/server/ai/audience";
import { saveFeedback } from "@/server/cabinet/feedback";
import {
  createInvites,
  INVITES_ENABLED,
  revokeInvite,
  revokeMember,
  setMemberAudience,
  type MemberRole,
} from "@/server/cabinet/invites";
import { createTemplate, deleteTemplate, saveCompanySettings, updateTemplate } from "@/server/cabinet/settings";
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
  // Возврат на страницу, с которой завернули на вход; по умолчанию — кабинет.
  const next = safeNextPath(String(form.get("next") ?? ""), "");
  if (next) return nextRedirect(next);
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

export async function checkDraftAction(number: number, body: string): Promise<DraftCheck | null> {
  const member = await memberForAction();
  const n = complaintNumber(number);
  const text = String(body ?? "").trim();
  if (!n || text.length < REPLY_MIN || text.length > REPLY_MAX) return null;
  return checkDraft(member, n, text);
}

export async function disputeLabelAction(form: FormData): Promise<void> {
  const member = await memberForAction();
  const n = complaintNumber(form.get("number"));
  const messageId = String(form.get("messageId") ?? "");
  if (n && UUID.test(messageId) && (await disputeReplyLabel(member, n, messageId))) refresh();
}

// ---------------------------------------------------------------- settings

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function saveSettingsAction(form: FormData): Promise<void> {
  const member = await memberForAction();
  const threshold = Number(form.get("alertThreshold"));
  await saveCompanySettings(member, {
    toneOfVoice: String(form.get("toneOfVoice") ?? ""),
    alertThreshold: Number.isFinite(threshold) ? threshold : 0,
  });
  redirect({ href: "/cabinet/settings?saved=1", locale: toLocale(form.get("locale")) });
}

/** Смена пароля аккаунта компании: итог — в ?pw= на странице настроек. */
export async function changePasswordAction(form: FormData): Promise<void> {
  const member = await memberForAction();
  const next = String(form.get("next") ?? "");
  const result =
    next !== String(form.get("repeat") ?? "")
      ? "mismatch"
      : await changePassword(member, String(form.get("current") ?? ""), next);
  redirect({ href: `/cabinet/settings?pw=${result}`, locale: toLocale(form.get("locale")) });
}

function templateInput(form: FormData) {
  return { title: String(form.get("title") ?? ""), body: String(form.get("body") ?? "") };
}

export async function createTemplateAction(form: FormData): Promise<void> {
  const member = await memberForAction();
  if (await createTemplate(member, templateInput(form))) refresh();
}

export async function updateTemplateAction(form: FormData): Promise<void> {
  const member = await memberForAction();
  const id = String(form.get("id") ?? "");
  if (UUID.test(id) && (await updateTemplate(member, id, templateInput(form)))) refresh();
}

export async function deleteTemplateAction(form: FormData): Promise<void> {
  const member = await memberForAction();
  const id = String(form.get("id") ?? "");
  if (!UUID.test(id)) return;
  await deleteTemplate(member, id);
  refresh();
}

// ---------------------------------------------------------------- команда

export interface InviteState {
  /** Ссылки показываются один раз, сразу после выписки: в БД их нет. */
  links?: string[];
  error?: "forbidden";
}

export async function createInviteAction(_prev: InviteState, form: FormData): Promise<InviteState> {
  const member = await memberForAction();
  if (member.role !== "owner" || !INVITES_ENABLED) return { error: "forbidden" };
  const role: MemberRole = form.get("role") === "owner" ? "owner" : "agent";
  const created = await createInvites(member.companyId, { count: 1, role, createdBy: member.id });
  refresh();
  return { links: created.map((invite) => invite.url) };
}

/** Блок сотрудника в «Команде»: физлица, бизнес или все отзывы. */
export async function setMemberAudienceAction(form: FormData): Promise<void> {
  const member = await memberForAction();
  const id = String(form.get("id") ?? "");
  const value = String(form.get("audience") ?? "");
  const audience = isAudience(value) ? value : null;
  if (UUID.test(id) && (await setMemberAudience(member, id, audience))) refresh();
}

export async function revokeMemberAction(form: FormData): Promise<void> {
  const member = await memberForAction();
  const id = String(form.get("id") ?? "");
  if (UUID.test(id) && (await revokeMember(member, id))) refresh();
}

export async function revokeInviteAction(form: FormData): Promise<void> {
  const member = await memberForAction();
  const id = String(form.get("id") ?? "");
  if (UUID.test(id) && (await revokeInvite(member, id))) refresh();
}

// ---------------------------------------------------------------- фидбек

export interface FeedbackState {
  status?: "sent" | "empty";
}

export async function feedbackAction(_prev: FeedbackState, form: FormData): Promise<FeedbackState> {
  const member = await memberForAction();
  const score = Number(form.get("score"));
  const saved = await saveFeedback(member, {
    useful: String(form.get("useful") ?? ""),
    missing: String(form.get("missing") ?? ""),
    score: Number.isInteger(score) && score > 0 ? score : null,
  });
  return { status: saved ? "sent" : "empty" };
}
