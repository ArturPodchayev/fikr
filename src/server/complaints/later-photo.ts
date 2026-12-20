import "server-only";
import { and, eq } from "drizzle-orm";
import { InlineKeyboard } from "grammy";
import { complaintUrl } from "@/lib/urls";
import { track } from "@/server/analytics";
import { initialSession, type SessionData } from "@/server/bot/context";
import { botT, isBotLang } from "@/server/bot/i18n";
import { PostgresSessionStorage } from "@/server/bot/session-storage";
import { getDb, schema } from "@/server/db";
import { safeSend } from "@/server/notify/telegram";
import { prepareWebPhoto } from "./web-photo";

/**
 * Скриншот к уже опубликованному отзыву через чат с ботом. Нужен Mini App на
 * iPhone: системная галерея во вложенном WebView Telegram открывается и тут же
 * закрывается. Отзыв публикуется без фото, бот просит скриншот и прикрепляет его.
 */

/** Сколько бот ждёт скриншот после публикации. */
export const PHOTO_LATER_TTL_MS = 30 * 60_000;

export interface PhotoLater {
  complaintId: string;
  number: number;
  at: number;
}

/** Ждёт ли бот скриншот к отзыву (и не истёк ли срок). */
export function pendingPhotoFor(session: Pick<SessionData, "photoFor">, now: number): PhotoLater | null {
  const p = session.photoFor;
  if (!p || now - p.at > PHOTO_LATER_TTL_MS) return null;
  return p;
}

/** После публикации из Mini App: отмечаем в сессии бота и просим прислать скриншот. */
export async function requestPhotoLater(input: {
  complaintId: string;
  number: number;
  telegramId: number;
  lang: string | null;
}): Promise<boolean> {
  const storage = new PostgresSessionStorage<SessionData>();
  const key = `tg:${input.telegramId}`;
  const session = (await storage.read(key)) ?? initialSession();
  await storage.write(key, {
    ...session,
    photoFor: { complaintId: input.complaintId, number: input.number, at: Date.now() },
  });
  const lang = isBotLang(input.lang) ? input.lang : "uz";
  return safeSend(input.telegramId, botT(lang)("photoLater.ask", { number: input.number }));
}

export type AttachLaterResult = "ok" | "rejected" | "failed" | "forbidden";

/** Прикрепляет скриншот к отзыву. Только автор: чужой отзыв не трогаем. */
export async function attachLaterPhoto(input: {
  complaintId: string;
  userId: string;
  bytes: Uint8Array;
}): Promise<AttachLaterResult> {
  const db = getDb();
  const [own] = await db
    .select({ id: schema.complaints.id })
    .from(schema.complaints)
    .where(and(eq(schema.complaints.id, input.complaintId), eq(schema.complaints.authorId, input.userId)))
    .limit(1);
  if (!own) return "forbidden";

  const prepared = await prepareWebPhoto({
    userId: input.userId,
    name: `later-${Date.now()}.jpg`,
    bytes: input.bytes,
    mimeType: "image/jpeg",
    useLlm: true,
  });
  if (prepared.status !== "ok") return prepared.status;
  const f = prepared.file;
  await db.insert(schema.complaintAttachments).values({
    complaintId: input.complaintId,
    kind: "photo",
    storagePath: f.path,
    mimeType: f.mimeType,
    sizeBytes: f.sizeBytes,
    redacted: f.redacted ?? false,
    facts: f.facts ?? null,
  });
  await track({
    name: "complaint_photo_attached",
    userId: input.userId,
    source: "bot",
    props: { later: true, complaint_id: input.complaintId },
  });
  return "ok";
}

/** Кнопка «Открыть отзыв» под ответом бота. */
export function openComplaintKeyboard(number: number, lang: string, label: string): InlineKeyboard | undefined {
  const url = complaintUrl(number, isBotLang(lang) ? lang : "uz");
  return url.startsWith("https://") ? new InlineKeyboard().url(label, url) : undefined;
}
