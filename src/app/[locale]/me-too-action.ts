"use server";

import { addWebMeToo } from "@/server/incidents";
import { currentWebUser } from "@/server/users/web-user";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type MeTooResult =
  | { status: "ok"; added: boolean; total: number }
  | { status: "login" }
  | { status: "gone" };

/**
 * «У меня тоже» с сайта и из Mini App. Вход — cookie сайта или initData Mini App
 * (на iPhone cookie во вложенном WebView может не дойти). Один голос на человека,
 * общий с ботом: ключ тот же, что ставит бот.
 */
export async function meTooAction(incidentId: string, initData: string, tma: boolean): Promise<MeTooResult> {
  if (!UUID.test(incidentId)) return { status: "gone" };
  const user = await currentWebUser(initData.slice(0, 4000) || null);
  if (!user) return { status: "login" };
  const result = await addWebMeToo(user, incidentId, tma ? "tma" : "web");
  if (!result) return { status: "gone" };
  return { status: "ok", ...result };
}
