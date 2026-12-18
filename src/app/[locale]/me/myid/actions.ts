"use server";

import { redirect } from "@/i18n/navigation";
import { getCurrentUser } from "@/server/users/auth";
import { verifyWithMyId } from "@/server/users/myid";
import { toLocale } from "../../cabinet/guard";

/** Server Action доступен прямым POST — пользователя проверяем здесь же. */
export async function confirmMyId(formData: FormData): Promise<void> {
  const locale = toLocale(formData.get("locale"));
  const user = await getCurrentUser();
  if (!user) return redirect({ href: "/me", locale });
  const ok = await verifyWithMyId(user.id);
  return redirect({ href: ok ? "/me?myid=done" : "/me/myid?error=1", locale });
}
