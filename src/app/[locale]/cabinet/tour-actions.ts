"use server";

import { finishTour, resetTour } from "@/server/cabinet/onboarding";
import { redirect } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { hasLocale } from "next-intl";
import { memberForAction } from "./guard";

/** Тур закончен или пропущен: записываем факт и событие. */
export async function finishTourAction(
  outcome: "completed" | "skipped",
  step: number,
): Promise<void> {
  const member = await memberForAction();
  await finishTour(member.id, member.companyId, outcome, step);
}

/** «Показать тур снова» в настройках: сбрасываем отметку и возвращаемся в обзор. */
export async function restartTourAction(formData: FormData): Promise<void> {
  const member = await memberForAction();
  await resetTour(member.id);
  const value = formData.get("locale");
  const locale = hasLocale(routing.locales, value) ? value : routing.defaultLocale;
  redirect({ href: "/cabinet", locale });
}
