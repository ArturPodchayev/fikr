import type { IdentityProviderId } from "./types";

export type TrustLevel = "telegram" | "phone" | "myid";

export interface VerificationRecord {
  provider: IdentityProviderId | string;
  subject: string;
  payload?: Record<string, unknown> | null;
}

/** Номер засчитывается, только если его подтвердил Telegram (свой контакт в боте или OIDC). */
const PHONE_PROVIDERS = new Set(["telegram_phone", "telegram_oidc"]);

/**
 * Уровень доверия из истории верификаций:
 * myid — MyID (в демо-режиме помечается demo), phone — подтверждённый +998, иначе telegram.
 */
export function trustLevelFor(records: VerificationRecord[]): { level: TrustLevel; demo: boolean } {
  const myid = records.find((r) => r.provider === "myid");
  if (myid) return { level: "myid", demo: myid.payload?.mode === "demo" };
  const phone = records.some((r) => PHONE_PROVIDERS.has(r.provider) && r.subject.startsWith("+998"));
  return { level: phone ? "phone" : "telegram", demo: false };
}
