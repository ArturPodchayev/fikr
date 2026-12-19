import "server-only";
import { hasFacts, piiRects, readEvidence } from "@/server/ai/evidence";
import { canReadScreenshots } from "@/server/ai/screenshot";
import { track } from "@/server/analytics";
import { storeComplaintFile } from "@/server/bot/files";
import { redactImage } from "@/server/images/redact";
import type { StoredFile } from "./create";

export type WebPhotoResult =
  | { status: "ok"; file: StoredFile }
  /** Не документ: мем, селфи, картинка не по делу. */
  | { status: "rejected" }
  /** Не смогли закрасить ПДн или сохранить — файла нет. */
  | { status: "failed" };

/**
 * Скриншот из веб-формы: Gemini читает факты и находит ПДн, ПДн закрашиваем
 * до сохранения. Оригинал без маски не храним: не вышло закрасить — файла нет.
 * Правила те же, что в боте (src/server/bot/handlers/intake.ts).
 */
export async function prepareWebPhoto(input: {
  userId: string;
  name: string;
  bytes: Uint8Array;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  /** Бюджет LLM на человека не исчерпан. */
  useLlm: boolean;
}): Promise<WebPhotoResult> {
  const reading =
    input.useLlm && canReadScreenshots() ? await readEvidence(input.bytes, input.mimeType) : null;
  if (reading) {
    await track({
      name: "complaint_screenshot_read",
      userId: input.userId,
      source: "web",
      props: {
        relevant: reading.relevant,
        found_text: Boolean(reading.text),
        chars: reading.text?.length ?? 0,
        pii_boxes: reading.pii.length,
        has_facts: hasFacts(reading.facts),
      },
    });
    if (!reading.relevant) {
      await track({ name: "complaint_photo_rejected", userId: input.userId, source: "web" });
      return { status: "rejected" };
    }
  }

  let bytes: Uint8Array | null = input.bytes;
  let mimeType: string = input.mimeType;
  let redacted = false;
  if (reading?.pii.length) {
    const masked = await redactImage(input.bytes, (w, h) => piiRects(reading.pii, w, h));
    bytes = masked?.bytes ?? null;
    if (masked) {
      mimeType = masked.mimeType;
      redacted = true;
    }
    await track({
      name: "complaint_photo_redacted",
      userId: input.userId,
      source: "web",
      props: { boxes: reading.pii.length, ok: redacted },
    });
  }
  if (!bytes) return { status: "failed" };

  const stored = await storeComplaintFile({ userId: input.userId, name: input.name, bytes, mimeType });
  if (!stored) return { status: "failed" };
  return { status: "ok", file: { ...stored, redacted, facts: reading?.facts ?? null } };
}
