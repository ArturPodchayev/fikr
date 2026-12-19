"use server";

import { finishTour, resetTour } from "@/server/cabinet/onboarding";
import { memberForAction } from "./guard";

/** Тур закончен или пропущен: записываем факт и событие. */
export async function finishTourAction(
  outcome: "completed" | "skipped",
  step: number,
): Promise<void> {
  const member = await memberForAction();
  await finishTour(member.id, member.companyId, outcome, step);
}

/** «Показать тур снова» в настройках: снимаем отметку у сотрудника. */
export async function restartTourAction(): Promise<void> {
  const member = await memberForAction();
  await resetTour(member.id);
}
