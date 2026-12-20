"use server";

import { redirect } from "@/i18n/navigation";
import { setUserLang } from "@/server/identity";
import { getCurrentUser } from "@/server/users/auth";

/**
 * Язык в настройках Mini App. Сохраняем в профиле — тогда бот, сайт и Mini App
 * говорят на одном языке (бот читает users.lang), и переводим на тот же /me.
 */
export async function setLanguage(formData: FormData): Promise<void> {
  const raw = formData.get("lang");
  const lang = raw === "ru" ? "ru" : "uz";
  const user = await getCurrentUser();
  if (user) await setUserLang(user.id, lang);
  // Из Mini App возвращаемся в её профиль, с сайта — в /me.
  const href = formData.get("next") === "/tma/home" ? "/tma/home" : "/me";
  redirect({ href, locale: lang });
}
