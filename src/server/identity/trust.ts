import type { IdentityProviderId } from "./types";

/** telegram → подтверждённый +998 → биометрия Able ID. Демо-уровней нет. */
export type TrustLevel = "telegram" | "phone" | "able";

export interface VerificationRecord {
  provider: IdentityProviderId | string;
  subject: string;
  payload?: Record<string, unknown> | null;
}

/** Номер засчитывается, только если его подтвердил Telegram (свой контакт в боте или OIDC). */
const PHONE_PROVIDERS = new Set(["telegram_phone", "telegram_oidc"]);

/**
 * Уровень доверия из истории верификаций:
 * able — биометрия Able ID (выше всех), phone — подтверждённый +998, иначе telegram.
 */
export function trustLevelFor(records: VerificationRecord[]): TrustLevel {
  if (records.some((r) => r.provider === "able_id")) return "able";
  const phone = records.some((r) => PHONE_PROVIDERS.has(r.provider) && r.subject.startsWith("+998"));
  return phone ? "phone" : "telegram";
}
