"use client";

import { useTransition } from "react";
import { restartTourAction } from "@/app/[locale]/cabinet/tour-actions";
import { DONE_KEY } from "./tour";

/**
 * «Показать тур снова»: снимаем отметку и у сотрудника, и на этом устройстве,
 * а потом перезагружаем обзор — тур начинается с первого шага.
 */
export function RestartTour({ label, href }: { label: string; href: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          await restartTourAction();
          try {
            window.localStorage.removeItem(DONE_KEY);
          } catch {
            // Приватный режим — отметки и не было.
          }
          window.location.assign(href);
        })
      }
      className="pr h-11 self-start rounded-[10px] bg-primary px-4 text-sm font-semibold text-primary-ink disabled:opacity-60"
    >
      {label}
    </button>
  );
}
