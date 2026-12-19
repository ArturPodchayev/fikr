import "server-only";
import { track } from "@/server/analytics";
import { getDb, schema } from "@/server/db";
import type { CabinetMember } from "./auth";

/** Фидбек о кабинете: что полезно, чего не хватает, оценка 1–5. */

const MAX_TEXT = 2000;

export interface FeedbackInput {
  useful: string;
  missing: string;
  score: number | null;
}

function trim(value: string): string | null {
  const text = value.trim().slice(0, MAX_TEXT);
  return text || null;
}

/** false — пустой фидбек: ни текста, ни оценки, сохранять нечего. */
export async function saveFeedback(member: CabinetMember, input: FeedbackInput): Promise<boolean> {
  const useful = trim(input.useful);
  const missing = trim(input.missing);
  const score =
    input.score !== null && Number.isInteger(input.score) && input.score >= 1 && input.score <= 5
      ? input.score
      : null;
  if (!useful && !missing && score === null) return false;

  await getDb().insert(schema.cabinetFeedback).values({
    companyId: member.companyId,
    memberId: member.id,
    useful,
    missing,
    score,
  });
  await track({
    name: "cabinet_feedback_sent",
    anonId: `member:${member.id}`,
    source: "web",
    props: { company_id: member.companyId, score, has_useful: Boolean(useful), has_missing: Boolean(missing) },
  });
  return true;
}
