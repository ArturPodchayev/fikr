import { createHash, createPublicKey, randomBytes, verify as verifySignature, type JsonWebKey } from "node:crypto";

/**
 * «Войти через Telegram» по OpenID Connect (https://core.telegram.org/bots/telegram-login):
 * authorization code + PKCE (S256), токен — Basic auth (client_id:client_secret),
 * id_token подписан ключом из JWKS. Модуль без Next и БД: fetch и время передаются явно.
 */

export const TELEGRAM_ISSUER = "https://oauth.telegram.org";
const AUTH_URL = `${TELEGRAM_ISSUER}/auth`;
const TOKEN_URL = `${TELEGRAM_ISSUER}/token`;
const JWKS_URL = `${TELEGRAM_ISSUER}/.well-known/jwks.json`;

/** phone — подтверждённый номер (нужно согласие пользователя), profile — id, имя, username. */
export const TELEGRAM_SCOPES = "openid profile phone";

export interface OidcClient {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function pkceChallenge(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

export function authorizeUrl(client: Omit<OidcClient, "clientSecret">, p: { state: string; verifier: string; nonce: string }): string {
  const url = new URL(AUTH_URL);
  url.search = new URLSearchParams({
    client_id: client.clientId,
    redirect_uri: client.redirectUri,
    response_type: "code",
    scope: TELEGRAM_SCOPES,
    state: p.state,
    nonce: p.nonce,
    code_challenge: pkceChallenge(p.verifier),
    code_challenge_method: "S256",
  }).toString();
  return url.toString();
}

/** Код → id_token. null — Telegram отказал (код истёк, неверный секрет, redirect_uri не зарегистрирован). */
export async function exchangeCode(
  client: OidcClient,
  code: string,
  verifier: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  const res = await fetchImpl(TOKEN_URL, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      authorization: `Basic ${Buffer.from(`${client.clientId}:${client.clientSecret}`).toString("base64")}`,
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: client.redirectUri,
      client_id: client.clientId,
      code_verifier: verifier,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    console.error(`[oidc] token exchange failed: HTTP ${res.status}`, (await res.text()).slice(0, 200));
    return null;
  }
  const body = (await res.json()) as { id_token?: unknown };
  return typeof body.id_token === "string" ? body.id_token : null;
}

export interface Jwks {
  keys: (JsonWebKey & { kid?: string; alg?: string })[];
}

let jwksCache: { value: Jwks; until: number } | undefined;

export async function fetchJwks(fetchImpl: typeof fetch = fetch, nowMs = Date.now()): Promise<Jwks> {
  if (jwksCache && jwksCache.until > nowMs) return jwksCache.value;
  const res = await fetchImpl(JWKS_URL, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`JWKS HTTP ${res.status}`);
  const value = (await res.json()) as Jwks;
  jwksCache = { value, until: nowMs + 60 * 60_000 };
  return value;
}

export interface TelegramClaims {
  /** Telegram user id — claim `id` (scope profile); `sub` — непрозрачный идентификатор, не он. */
  telegramId: number;
  name?: string;
  username?: string;
  picture?: string;
  /** +<цифры>, если пользователь разрешил scope phone. */
  phone?: string;
  sub: string;
}

const ALGS: Record<string, { hash: string; dsaEncoding?: "ieee-p1363" }> = {
  RS256: { hash: "sha256" },
  ES256: { hash: "sha256", dsaEncoding: "ieee-p1363" },
};

function decodePart<T>(part: string): T {
  return JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as T;
}

/**
 * Проверка id_token: подпись (RS256 по умолчанию в BotFather, ES256), iss, aud = Client ID,
 * exp, nonce. EdDSA / ES256K не поддерживаем: с ними Telegram не отдаёт profile и phone.
 */
export function verifyIdToken(
  idToken: string,
  opts: { clientId: string; nonce: string; jwks: Jwks; nowSeconds?: number },
): TelegramClaims | null {
  const parts = idToken.split(".");
  if (parts.length !== 3) return null;
  const [h, p, s] = parts as [string, string, string];
  let header: { alg?: string; kid?: string };
  let claims: Record<string, unknown>;
  try {
    header = decodePart(h);
    claims = decodePart(p);
  } catch {
    return null;
  }
  const alg = header.alg ? ALGS[header.alg] : undefined;
  if (!alg) return null;
  const jwk = opts.jwks.keys.find((k) => (header.kid ? k.kid === header.kid : true) && (!k.alg || k.alg === header.alg));
  if (!jwk) return null;

  let valid = false;
  try {
    const key = createPublicKey({ key: jwk, format: "jwk" });
    valid = verifySignature(
      alg.hash,
      Buffer.from(`${h}.${p}`),
      alg.dsaEncoding ? { key, dsaEncoding: alg.dsaEncoding } : key,
      Buffer.from(s, "base64url"),
    );
  } catch {
    return null;
  }
  if (!valid) return null;

  const now = opts.nowSeconds ?? Math.floor(Date.now() / 1000);
  const aud = Array.isArray(claims.aud) ? claims.aud.map(String) : [String(claims.aud)];
  if (claims.iss !== TELEGRAM_ISSUER || !aud.includes(opts.clientId)) return null;
  if (typeof claims.exp !== "number" || claims.exp <= now) return null;
  if (claims.nonce !== undefined && claims.nonce !== opts.nonce) return null;

  const telegramId = Number(claims.id);
  if (!Number.isSafeInteger(telegramId) || telegramId <= 0) return null;
  const phoneDigits = typeof claims.phone_number === "string" ? claims.phone_number.replace(/\D/g, "") : "";
  return {
    telegramId,
    sub: String(claims.sub),
    name: typeof claims.name === "string" ? claims.name : undefined,
    username: typeof claims.preferred_username === "string" ? claims.preferred_username : undefined,
    picture: typeof claims.picture === "string" ? claims.picture : undefined,
    phone: phoneDigits.length >= 9 ? `+${phoneDigits}` : undefined,
  };
}
