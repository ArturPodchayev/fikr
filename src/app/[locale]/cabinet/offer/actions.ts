"use server";

import { redirect } from "@/i18n/navigation";
import { acceptOfferForMember } from "@/server/offer/consent";
import { memberBeforeOffer, toLocale } from "../guard";

/**
 * Акцепт оферты для компаний: сохраняем кто, когда и какую редакцию принял,
 * и только после этого открываем кабинет.
 */
export async function acceptOfferAction(form: FormData): Promise<void> {
  const locale = toLocale(form.get("locale"));
  const member = await memberBeforeOffer();
  if (form.get("accept") !== "on") return redirect({ href: "/cabinet/offer?error=1", locale });
  await acceptOfferForMember(member.id);
  redirect({ href: "/cabinet", locale });
}
