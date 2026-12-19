"use server";

import { startAbleCheck, type AbleErrorCode } from "@/server/identity/able-id";
import { getCurrentUser } from "@/server/users/auth";

export interface AbleFormState {
  error?: AbleErrorCode | "consent" | "anonymous";
  /** Открыть проверку: web — переход, Mini App — Telegram.WebApp.openLink. */
  fullUrl?: string;
}

/** ПИНФЛ и дата рождения уходят только в Able ID; в state и логи не попадают. */
export async function startAble(_prev: AbleFormState, formData: FormData): Promise<AbleFormState> {
  const user = await getCurrentUser();
  if (!user) return { error: "anonymous" };
  if (formData.get("consent") !== "on") return { error: "consent" };

  const result = await startAbleCheck({
    userId: user.id,
    pinfl: String(formData.get("pinfl") ?? "").replace(/\s+/g, ""),
    birthDate: String(formData.get("birthDate") ?? "").trim(),
    lang: formData.get("locale") === "ru" ? "ru" : "uz",
    channel: formData.get("channel") === "tma" ? "tma" : "web",
  });
  return result.ok ? { fullUrl: result.fullUrl } : { error: result.code };
}
