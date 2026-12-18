import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Подписанные токены без внешних зависимостей (HMAC-SHA256).
 * Чистые функции: секрет и время передаются явно — легко тестировать.
 * Каждый вид токена подписывается со своим префиксом (domain separation),
 * чтобы подпись одного вида нельзя было выдать за другой.
 */

function hmac(secret: string, purpose: string, data: string): string {
  return createHmac("sha256", secret).update(`${purpose}:${data}`).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

// ---------------------------------------------------------------- session

export interface SessionPayload {
  /** business_members.id */
  memberId: string;
  /** Unix-время истечения, секунды. */
  expiresAt: number;
}

export const SESSION_TTL_SECONDS = 14 * 24 * 60 * 60;

/** `<base64url(json)>.<hmac>` — значение httpOnly cookie. */
export function signSession(payload: SessionPayload, secret: string): string {
  const data = Buffer.from(
    JSON.stringify({ m: payload.memberId, e: payload.expiresAt }),
  ).toString("base64url");
  return `${data}.${hmac(secret, "session", data)}`;
}

export function verifySession(
  token: string | undefined,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): SessionPayload | null {
  if (!token) return null;
  const [data, sig, extra] = token.split(".");
  if (!data || !sig || extra !== undefined) return null;
  if (!safeEqual(sig, hmac(secret, "session", data))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, "base64url").toString("utf8")) as {
      m?: unknown;
      e?: unknown;
    };
    if (typeof parsed.m !== "string" || typeof parsed.e !== "number") return null;
    if (parsed.e <= nowSeconds) return null;
    return { memberId: parsed.m, expiresAt: parsed.e };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- telegram bind

/**
 * Токен для deep link `t.me/<bot>?start=bind_<token>`.
 * Telegram разрешает в start-параметре только [A-Za-z0-9_-] и до 64 символов,
 * поэтому: uuid без дефисов (32) + "_" + усечённая подпись (22) = 55, с префиксом 60.
 */
const BIND_SIG_LENGTH = 22;
const UUID_HEX = /^[0-9a-f]{32}$/;

export function signBindToken(memberId: string, secret: string): string {
  const hex = memberId.replaceAll("-", "").toLowerCase();
  return `${hex}_${hmac(secret, "bind", hex).slice(0, BIND_SIG_LENGTH)}`;
}

/** Возвращает memberId (uuid с дефисами) или null, если подпись не сходится. */
export function verifyBindToken(token: string, secret: string): string | null {
  const sep = token.indexOf("_");
  if (sep < 0) return null;
  const hex = token.slice(0, sep);
  const sig = token.slice(sep + 1);
  if (!UUID_HEX.test(hex)) return null;
  if (!safeEqual(sig, hmac(secret, "bind", hex).slice(0, BIND_SIG_LENGTH))) return null;
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

// ---------------------------------------------------------------- generic signed payloads

/**
 * `<base64url(json)>.<hmac>` с назначением (purpose) и сроком `e` (секунды).
 * Сессия пользователя сайта, состояние OIDC-входа — всё через одну пару функций.
 */
export function signPayload<T extends object>(
  purpose: string,
  payload: T,
  expiresAt: number,
  secret: string,
): string {
  const data = Buffer.from(JSON.stringify({ ...payload, e: expiresAt })).toString("base64url");
  return `${data}.${hmac(secret, purpose, data)}`;
}

export function verifyPayload<T extends object>(
  purpose: string,
  token: string | undefined,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): (T & { e: number }) | null {
  if (!token) return null;
  const [data, sig, extra] = token.split(".");
  if (!data || !sig || extra !== undefined) return null;
  if (!safeEqual(sig, hmac(secret, purpose, data))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, "base64url").toString("utf8")) as T & { e?: unknown };
    if (typeof parsed.e !== "number" || parsed.e <= nowSeconds) return null;
    return parsed as T & { e: number };
  } catch {
    return null;
  }
}

/** Сессия пользователя сайта и Mini App (не путать с сессией кабинета компании). */
export const USER_SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;

export function signUserSession(userId: string, expiresAt: number, secret: string): string {
  return signPayload("user", { u: userId }, expiresAt, secret);
}

export function verifyUserSession(token: string | undefined, secret: string, nowSeconds?: number): string | null {
  const payload = verifyPayload<{ u?: unknown }>("user", token, secret, nowSeconds);
  return payload && typeof payload.u === "string" ? payload.u : null;
}
