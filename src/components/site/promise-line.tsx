import { useFormatter, useTranslations } from "next-intl";
import type { PromiseState } from "@/server/ai/promise";
import { Check, Clock, Cross } from "./icons";

const TONE: Record<PromiseState, string> = {
  pending: "text-ink-soft",
  overdue: "text-warn font-medium",
  kept: "text-ok font-medium",
  broken: "text-danger font-medium",
};

const ICON: Record<PromiseState, typeof Clock> = {
  pending: Clock,
  overdue: Clock,
  kept: Check,
  broken: Cross,
};

/** «Обещано до …» / «Срок вышел» / ответ автора «Выполнили?». Состояние считается при чтении. */
export function PromiseLine({ state, promisedUntil }: { state: PromiseState; promisedUntil: string }) {
  const t = useTranslations("web.promise");
  const format = useFormatter();
  const Icon = ICON[state];
  const date = format.dateTime(new Date(`${promisedUntil}T12:00:00+05:00`), {
    day: "numeric",
    month: "long",
    timeZone: "Asia/Tashkent",
  });
  return (
    <p className={`mt-2 flex items-center gap-1.5 text-sm ${TONE[state]}`}>
      <Icon className="size-4 shrink-0" />
      {t(state, { date })}
    </p>
  );
}
