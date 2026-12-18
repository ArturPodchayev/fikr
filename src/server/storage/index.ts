import "server-only";
import { requireEnv, serverEnv } from "@/env";

/**
 * Приватное хранилище файлов жалоб (Supabase Storage, REST API).
 * Файлы не публичные: голос и фото чеков могут содержать ПДн.
 * Наружу отдаём только временные подписанные ссылки.
 */

const DEFAULT_BUCKET = "complaint-media";

export function isStorageConfigured(): boolean {
  const env = serverEnv();
  return Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
}

function config() {
  const env = serverEnv();
  return {
    url: requireEnv("SUPABASE_URL").replace(/\/$/, ""),
    key: requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
    bucket: env.SUPABASE_STORAGE_BUCKET ?? DEFAULT_BUCKET,
  };
}

function headers(key: string, extra: Record<string, string> = {}) {
  return { authorization: `Bearer ${key}`, apikey: key, ...extra };
}

/** Загружает файл и возвращает путь внутри бакета. */
export async function uploadFile(
  path: string,
  body: Uint8Array,
  contentType: string,
): Promise<string> {
  const { url, key, bucket } = config();
  const res = await fetch(`${url}/storage/v1/object/${bucket}/${path}`, {
    method: "POST",
    headers: headers(key, { "content-type": contentType, "x-upsert": "true" }),
    body: Buffer.from(body),
  });
  if (!res.ok) {
    throw new Error(`storage upload failed: ${res.status} ${await res.text()}`);
  }
  return path;
}

/** Временная ссылка на приватный файл (для кабинета компании). */
export async function createSignedUrl(
  path: string,
  expiresInSeconds = 3600,
): Promise<string> {
  const { url, key, bucket } = config();
  const res = await fetch(`${url}/storage/v1/object/sign/${bucket}/${path}`, {
    method: "POST",
    headers: headers(key, { "content-type": "application/json" }),
    body: JSON.stringify({ expiresIn: expiresInSeconds }),
  });
  if (!res.ok) {
    throw new Error(`storage sign failed: ${res.status} ${await res.text()}`);
  }
  const { signedURL } = (await res.json()) as { signedURL: string };
  return `${url}/storage/v1${signedURL}`;
}

/** Создаёт приватный бакет, если его нет. Идемпотентно. */
export async function ensureBucket(): Promise<"created" | "exists"> {
  const { url, key, bucket } = config();
  const res = await fetch(`${url}/storage/v1/bucket`, {
    method: "POST",
    headers: headers(key, { "content-type": "application/json" }),
    body: JSON.stringify({ id: bucket, name: bucket, public: false }),
  });
  if (res.ok) return "created";
  const text = await res.text();
  if (res.status === 409 || /already exists/i.test(text)) return "exists";
  throw new Error(`storage bucket create failed: ${res.status} ${text}`);
}
