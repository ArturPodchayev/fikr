"use server";

import { getCurrentMember } from "@/server/cabinet/auth";
import { getLlm } from "@/server/llm";
import { maskPii } from "@/server/moderation/pii";

const SYSTEM = `You draft a public reply from a company's support team to a customer review of its mobile app in Google Play or App Store (Uzbekistan).
Reply in the same language as the review (Uzbek in Latin script with ASCII apostrophes, or Russian). 30-90 words, plain text, no markdown.
Greet; acknowledge the specific problem in the customer's words; apologize where appropriate; say the team will check it; ask to write to support in the app or chat with details (never card numbers, passwords or SMS codes); sign as the company.
Never invent facts, refunds, amounts, deadlines or promises. Masked data (****) stays masked. Output only the reply text.`;

/** AI-черновик ответа на отзыв из стора. Публикует его сотрудник сам, в сторе. */
export async function draftStoreReply(review: string): Promise<string | null> {
  const member = await getCurrentMember();
  if (!member) return null;
  const llm = getLlm();
  if (!llm) return null;
  const text = await llm.completeText({
    tier: "writer",
    system: SYSTEM,
    user: JSON.stringify({ company: member.companyName, review: maskPii(review.slice(0, 2000)).text }),
    maxTokens: 800,
  });
  return text?.trim() || null;
}
