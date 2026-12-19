import "server-only";
import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { and, count, desc, eq, gt } from "drizzle-orm";
import { clientEnv, serverEnv } from "@/env";
import { track } from "@/server/analytics";
import { getDb, schema } from "@/server/db";

/**
 * Able ID (theable.tech) — биометрическая проверка личности: liveness + сверка лица
 * с фото в паспортной базе. Мы храним только факт и время проверки:
 * ни ПИНФЛ, ни дату рождения, ни фото. Тела запросов не логируем (там secret и ПИНФЛ).
 */

/** Dev-стенд Able ID: допустим только явным ABLEID_BASE_URL, по умолчанию не подставляется. */
export const ABLE_DEV_BASE_URL = "https://ableid-dev-back.theable.tech";
/** Сессия проверки живёт 10 минут; по истечении вебхук не приходит. */
export const ABLE_SESSION_TTL_MS = 10 * 60 * 1000;
/** Не больше стольких попыток в час на пользователя. */
export const ABLE_MAX_ATTEMPTS_PER_HOUR = 3;
/** Наш код «этот паспорт уже привязан к другому аккаунту» (не из Able ID). */
export const ABLE_DUPLICATE_CODE = -1;

export interface AbleConfig {
  baseUrl: string;
  projectId: string;
  secret: string;
  appUrl: string;
  env: "dev" | "prod";
}

/** null — Able ID выключен (нет режима live или ключей): кнопок нет, ничего не падает. */
export function ableConfig(): AbleConfig | null {
  const env = serverEnv();
  if (env.ABLEID_MODE !== "live") return null;
  const appUrl = clientEnv.NEXT_PUBLIC_APP_URL;
  if (!env.ABLEID_PROJECT_ID || !env.ABLEID_SECRET || !env.SESSION_SECRET) return null;
  // Адрес стенда задаётся явно: молчаливого фолбэка на dev нет.
  if (!env.ABLEID_BASE_URL?.startsWith("https://")) return null;
  if (!appUrl?.startsWith("https://")) return null; // hooks принимают только HTTPS
  const baseUrl = env.ABLEID_BASE_URL.replace(/\/$/, "");
  return {
    baseUrl,
    projectId: env.ABLEID_PROJECT_ID,
    secret: env.ABLEID_SECRET,
    appUrl: appUrl.replace(/\/$/, ""),
    env: baseUrl === ABLE_DEV_BASE_URL ? "dev" : "prod",
  };
}

export function ableWebhookUrl(config: AbleConfig): string {
  return `${config.appUrl}/api/able/webhook`;
}

// ------------------------------------------------------------------ hash

const sha1Hex = (s: string) => createHash("sha1").update(s, "utf8").digest("hex");

/** hash вебхука: SHA1(SHA1(projectId + secret).toUpperCase() + attemptId).toUpperCase(). */
export function ableHash(projectId: string, secret: string, attemptId: string): string {
  return sha1Hex(sha1Hex(projectId + secret).toUpperCase() + attemptId).toUpperCase();
}

/** Сравнение за постоянное время; длина не совпала — сразу false. */
export function verifyAbleHash(
  projectId: string,
  secret: string,
  attemptId: string,
  hash: string,
): boolean {
  const expected = Buffer.from(ableHash(projectId, secret, attemptId), "utf8");
  const actual = Buffer.from(hash, "utf8");
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

/** ПИНФЛ не храним: ключевой хэш, по которому один паспорт = один аккаунт. */
export function ableSubjectHash(pinfl: string, sessionSecret: string): string {
  return createHmac("sha256", sessionSecret).update(pinfl, "utf8").digest("hex");
}

// ------------------------------------------------------------------ ошибки

export type AbleErrorCode =
  | "invalid_pinfl"
  | "mismatch"
  | "not_found"
  | "limit"
  | "expired"
  | "oneid_blocked"
  | "unavailable"
  | "rate_limited"
  | "duplicate";

/** Коды Able ID → понятные тексты (ключи web.able.errors.*). */
export function mapAbleError(statusCode: number): AbleErrorCode {
  switch (statusCode) {
    case 10103:
      return "invalid_pinfl";
    case 10105:
      return "mismatch";
    case 20005:
    case 20201:
      return "not_found";
    case 10100:
      return "limit";
    case 10101:
      return "expired";
    case 20423:
      return "oneid_blocked";
    case ABLE_DUPLICATE_CODE:
      return "duplicate";
    default:
      return "unavailable";
  }
}

/** pending старше 10 минут — сессия истекла (вебхук уже не придёт), cron не нужен. */
export function isAbleAttemptExpired(createdAt: Date, now: Date): boolean {
  return now.getTime() - createdAt.getTime() > ABLE_SESSION_TTL_MS;
}

/** Статус попытки «на сейчас»: pending превращается в expired при чтении. */
export function ableAttemptView(
  attempt: { status: "pending" | "passed" | "failed"; createdAt: Date; errorCode: number | null },
  now: Date,
): { status: "pending" | "passed" | "failed" | "expired"; error: AbleErrorCode | null } {
  if (attempt.status === "pending" && isAbleAttemptExpired(attempt.createdAt, now)) {
    return { status: "expired", error: "expired" };
  }
  return {
    status: attempt.status,
    error: attempt.status === "failed" ? mapAbleError(attempt.errorCode ?? 0) : null,
  };
}

// ------------------------------------------------------------------ старт

export interface AbleStartInput {
  userId: string;
  pinfl: string;
  birthDate: string; // DD.MM.YYYY
  lang: "uz" | "ru";
  channel: "web" | "tma";
}

export type AbleStartResult =
  | { ok: true; fullUrl: string }
  | { ok: false; code: AbleErrorCode };

export function isValidPinfl(pinfl: string): boolean {
  return /^\d{14}$/.test(pinfl);
}

export function isValidBirthDate(birthDate: string): boolean {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(birthDate);
  if (!m) return false;
  const [, dd, mm, yyyy] = m.map(Number) as unknown as [string, number, number, number];
  const d = new Date(Date.UTC(yyyy, mm - 1, dd));
  return (
    d.getUTCFullYear() === yyyy &&
    d.getUTCMonth() === mm - 1 &&
    d.getUTCDate() === dd &&
    yyyy >= 1900 &&
    d.getTime() < Date.now()
  );
}

interface AbleStartResponse {
  statusCode: number;
  type: string;
  message?: string;
  data: { attemptId: string; fullUrl: string; lang: string } | null;
}

/**
 * Создаёт попытку и сессию проверки. ПИНФЛ в БД не попадает (только HMAC),
 * тело запроса и ответа не логируются.
 */
export async function startAbleCheck(input: AbleStartInput): Promise<AbleStartResult> {
  const config = ableConfig();
  if (!config) return { ok: false, code: "unavailable" };
  if (!isValidPinfl(input.pinfl)) return { ok: false, code: "invalid_pinfl" };
  if (!isValidBirthDate(input.birthDate)) return { ok: false, code: "mismatch" };

  const db = getDb();
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const [{ value: recent }] = await db
    .select({ value: count() })
    .from(schema.ableAttempts)
    .where(
      and(
        eq(schema.ableAttempts.userId, input.userId),
        gt(schema.ableAttempts.createdAt, hourAgo),
      ),
    );
  if (recent >= ABLE_MAX_ATTEMPTS_PER_HOUR) return { ok: false, code: "rate_limited" };

  const transactionId = randomUUID();
  const subjectHash = ableSubjectHash(input.pinfl, serverEnv().SESSION_SECRET!);
  const [attempt] = await db
    .insert(schema.ableAttempts)
    .values({ userId: input.userId, transactionId, subjectHash, channel: input.channel })
    .returning({ id: schema.ableAttempts.id });

  let parsed: AbleStartResponse;
  try {
    const res = await fetch(`${config.baseUrl}/check/start/second`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        projectId: config.projectId,
        secret: config.secret,
        transactionId,
        pinfl: input.pinfl,
        birthDate: input.birthDate,
        lang: input.lang,
        hooks: [ableWebhookUrl(config)],
      }),
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
    parsed = (await res.json()) as AbleStartResponse;
  } catch {
    // Сеть/таймаут: тело и причину не логируем (там ПДн), код 0 = сервис недоступен.
    await finishAttempt(attempt!.id, "failed", 0);
    return { ok: false, code: "unavailable" };
  }

  if (parsed.statusCode === 200 && parsed.type === "SUCCESS" && parsed.data) {
    await db
      .update(schema.ableAttempts)
      .set({ attemptId: parsed.data.attemptId })
      .where(eq(schema.ableAttempts.id, attempt!.id));
    await track({
      name: "able_id_started",
      userId: input.userId,
      source: input.channel,
      props: { channel: input.channel },
    });
    return { ok: true, fullUrl: parsed.data.fullUrl };
  }

  await finishAttempt(attempt!.id, "failed", parsed.statusCode);
  return { ok: false, code: mapAbleError(parsed.statusCode) };
}

async function finishAttempt(
  id: string,
  status: "passed" | "failed",
  errorCode: number | null,
): Promise<void> {
  await getDb()
    .update(schema.ableAttempts)
    .set({ status, errorCode, finishedAt: new Date() })
    .where(eq(schema.ableAttempts.id, id));
}

/** Последняя попытка пользователя — для страниц результата и опроса статуса. */
export async function latestAbleAttempt(userId: string) {
  const [attempt] = await getDb()
    .select()
    .from(schema.ableAttempts)
    .where(eq(schema.ableAttempts.userId, userId))
    .orderBy(desc(schema.ableAttempts.createdAt))
    .limit(1);
  return attempt ?? null;
}
