import { clientEnv } from "@/env";

export function appUrl(): string {
  return (clientEnv.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

/** Префикс локали: uz — по умолчанию без префикса, ru — /ru. */
function localePrefix(lang?: "uz" | "ru"): string {
  return lang === "ru" ? "/ru" : "";
}

/** Публичная страница жалобы: короткий номер вместо uuid. */
export function complaintUrl(number: number, lang?: "uz" | "ru"): string {
  return `${appUrl()}${localePrefix(lang)}/c/${number}`;
}

export function banksUrl(lang?: "uz" | "ru"): string {
  return `${appUrl()}${localePrefix(lang)}/banks`;
}

export function companyUrl(slug: string, lang?: "uz" | "ru"): string {
  return `${appUrl()}${localePrefix(lang)}/company/${slug}`;
}

/** Публичная оферта. audience — вкладка «для пользователей» или «для компаний». */
export function offerUrl(lang?: "uz" | "ru", audience: "users" | "companies" = "users"): string {
  const query = audience === "companies" ? "?for=companies" : "";
  return `${appUrl()}${localePrefix(lang)}/offer${query}`;
}
