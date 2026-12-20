import { useTranslations } from "next-intl";
import { amountUzs, riskReasons, type PriorityInput } from "@/server/cabinet/priority";
import type { ComplaintStatus } from "@/server/cabinet/queue";

/** Палитра DESIGN.md: янтарь — ждёт действия, изумруд — отвечено/решено, красный — плохо. */
const STATUS_CLASS: Record<ComplaintStatus, string> = {
  new: "bg-warn-soft text-warn",
  in_progress: "bg-stone-100 text-stone-700",
  answered: "bg-surface-soft text-foreground-strong",
  resolved: "bg-emerald-600 text-white",
  not_resolved: "bg-danger-soft text-danger",
  escalated: "bg-red-600 text-white",
};

export function StatusPill({ status }: { status: ComplaintStatus }) {
  const t = useTranslations("cabinet.status");
  return (
    <span className={`inline-flex rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap ${STATUS_CLASS[status]}`}>
      {t(status)}
    </span>
  );
}

/** Причины высокого риска: срочность, мошенничество, регулятор, уход, крупная сумма. */
export function RiskBadges({ complaint }: { complaint: PriorityInput }) {
  const t = useTranslations("cabinet.risk");
  const reasons = riskReasons(complaint);
  if (!reasons.length) return null;
  const amount = amountUzs(complaint);
  return (
    <span className="inline-flex flex-wrap gap-1">
      {reasons.map((reason) => (
        <span
          key={reason}
          className="rounded-md border border-red-200 bg-danger-soft px-1.5 py-0.5 text-xs font-medium whitespace-nowrap text-danger"
        >
          {reason === "amount" && amount !== null
            ? t("amount", { amount: Math.round(amount).toLocaleString("ru-RU").replace(/ /g, " ") })
            : t(reason)}
        </span>
      ))}
    </span>
  );
}
