import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Проверка initData Telegram Mini App (https://core.telegram.org/bots/webapps):
 * secret_key = HMAC_SHA256(key="WebAppData", msg=bot_token),
 * hash = hex(HMAC_SHA256(key=secret_key, msg=data_check_string)),
 * data_check_string — все поля, кроме hash, по алфавиту, «key=value» через \n.
 */

export interface WebAppUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
}

/** Сутки: старый initData из истории браузера не должен входить заново. */
export const INIT_DATA_MAX_AGE_SECONDS = 24 * 60 * 60;

export function signInitData(fields: Record<string, string>, botToken: string): string {
  const dataCheck = Object.keys(fields)
    .sort()
    .map((k) => `${k}=${fields[k]}`)
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  return createHmac("sha256", secret).update(dataCheck).digest("hex");
}

export function verifyInitData(
  initData: string,
  botToken: string,
  nowSeconds = Math.floor(Date.now() / 1000),
  maxAgeSeconds = INIT_DATA_MAX_AGE_SECONDS,
): { user: WebAppUser; authDate: number } | null {
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash || !/^[0-9a-f]{64}$/.test(hash)) return null;
  const fields: Record<string, string> = {};
  for (const [k, v] of params) if (k !== "hash") fields[k] = v;

  const expected = Buffer.from(signInitData(fields, botToken), "hex");
  if (!timingSafeEqual(expected, Buffer.from(hash, "hex"))) return null;

  const authDate = Number(fields.auth_date);
  if (!Number.isFinite(authDate) || nowSeconds - authDate > maxAgeSeconds) return null;
  try {
    const user = JSON.parse(fields.user ?? "null") as WebAppUser | null;
    if (!user || !Number.isSafeInteger(user.id) || user.id <= 0) return null;
    return { user, authDate };
  } catch {
    return null;
  }
}
