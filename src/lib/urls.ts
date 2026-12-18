import { clientEnv } from "@/env";

export function appUrl(): string {
  return (clientEnv.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

/** Публичная страница жалобы: короткий номер вместо uuid. */
export function complaintUrl(number: number): string {
  return `${appUrl()}/c/${number}`;
}
