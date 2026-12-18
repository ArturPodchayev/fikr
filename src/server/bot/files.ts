import "server-only";
import { requireEnv } from "@/env";
import type { StoredFile } from "@/server/complaints/create";
import { isStorageConfigured, uploadFile } from "@/server/storage";

/** Скачивает файл, присланный боту (лимит Bot API — 20 МБ). */
export async function downloadTelegramFile(filePath: string): Promise<Uint8Array> {
  const token = requireEnv("TELEGRAM_BOT_TOKEN");
  const res = await fetch(`https://api.telegram.org/file/bot${token}/${filePath}`);
  if (!res.ok) throw new Error(`telegram file download failed: ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

/** Сохраняет файл в приватное хранилище; null — хранилище не настроено. */
export async function storeComplaintFile(input: {
  userId: string;
  name: string;
  bytes: Uint8Array;
  mimeType: string;
}): Promise<StoredFile | null> {
  if (!isStorageConfigured()) return null;
  const path = `complaints/${input.userId}/${Date.now()}-${input.name}`;
  await uploadFile(path, input.bytes, input.mimeType);
  return { path, mimeType: input.mimeType, sizeBytes: input.bytes.byteLength };
}
