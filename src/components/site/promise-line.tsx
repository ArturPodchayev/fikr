import { useFormatter, useTranslations } from "next-intl";
import type { PromiseState } from "@/server/ai/promise";

const TONE: Record<PromiseState, string> = {
  pending: "text-sky-800",
  overdue: "text-amber-800 font-medium",
  kept: "text-emerald-800",
  broken: "text-red-700 font-medium",
};

/** «Обещано до …» / «Срок вышел» / ответ автора «Выполнили?». Состояние считается при чтении. */
export function PromiseLine({ state, promisedUntil }: { state: PromiseState; promisedUntil: string }) {
  const t = useTranslations("web.promise");
  const format = useFormatter();
  const date = format.dateTime(new Date(`${promisedUntil}T12:00:00+05:00`), {
    day: "numeric",
    month: "long",
    timeZone: "Asia/Tashkent",
  });
  return <p className={`mt-2 text-sm ${TONE[state]}`}>{t(state, { date })}</p>;
}
