import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { track } from "@/server/analytics";
import { getDb, schema } from "@/server/db";
import { DEFAULT_SPIKE_THRESHOLD } from "@/server/incidents";
import type { CabinetMember } from "./auth";

/** Настройки компании: tone of voice, порог всплеска, шаблоны ответов. Всё в рамках companyId сотрудника. */

export const TONE_MAX = 2000;
export const TEMPLATE_TITLE_MAX = 120;
export const TEMPLATE_BODY_MAX = 4000;
export const THRESHOLD_MIN = 2;
export const THRESHOLD_MAX = 500;

export async function getCompanySettings(companyId: string) {
  const [row] = await getDb()
    .select()
    .from(schema.companySettings)
    .where(eq(schema.companySettings.companyId, companyId));
  return { toneOfVoice: row?.toneOfVoice ?? "", alertThreshold: row?.alertThreshold ?? DEFAULT_SPIKE_THRESHOLD };
}

export async function saveCompanySettings(
  member: CabinetMember,
  input: { toneOfVoice: string; alertThreshold: number },
): Promise<void> {
  const values = {
    toneOfVoice: input.toneOfVoice.trim().slice(0, TONE_MAX) || null,
    alertThreshold: Math.min(THRESHOLD_MAX, Math.max(THRESHOLD_MIN, Math.round(input.alertThreshold))),
  };
  await getDb()
    .insert(schema.companySettings)
    .values({ companyId: member.companyId, ...values })
    .onConflictDoUpdate({ target: schema.companySettings.companyId, set: values });
  await track({
    name: "company_settings_saved",
    anonId: `member:${member.id}`,
    source: "web",
    props: { company_id: member.companyId, has_tone: Boolean(values.toneOfVoice), alert_threshold: values.alertThreshold },
  });
}

export function listTemplates(companyId: string) {
  return getDb()
    .select({ id: schema.responseTemplates.id, title: schema.responseTemplates.title, body: schema.responseTemplates.body })
    .from(schema.responseTemplates)
    .where(eq(schema.responseTemplates.companyId, companyId))
    .orderBy(asc(schema.responseTemplates.createdAt));
}

function clean(input: { title: string; body: string }) {
  const title = input.title.trim().slice(0, TEMPLATE_TITLE_MAX);
  const body = input.body.trim().slice(0, TEMPLATE_BODY_MAX);
  return title && body ? { title, body } : null;
}

export async function createTemplate(member: CabinetMember, input: { title: string; body: string }): Promise<boolean> {
  const values = clean(input);
  if (!values) return false;
  await getDb().insert(schema.responseTemplates).values({ companyId: member.companyId, ...values });
  return true;
}

export async function updateTemplate(
  member: CabinetMember,
  id: string,
  input: { title: string; body: string },
): Promise<boolean> {
  const values = clean(input);
  if (!values) return false;
  const rows = await getDb()
    .update(schema.responseTemplates)
    .set(values)
    .where(and(eq(schema.responseTemplates.id, id), eq(schema.responseTemplates.companyId, member.companyId)))
    .returning({ id: schema.responseTemplates.id });
  return rows.length > 0;
}

export async function deleteTemplate(member: CabinetMember, id: string): Promise<void> {
  await getDb()
    .delete(schema.responseTemplates)
    .where(and(eq(schema.responseTemplates.id, id), eq(schema.responseTemplates.companyId, member.companyId)));
}
