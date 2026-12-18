import { useTranslations } from "next-intl";
import { amountUzs, riskReasons, type PriorityInput } from "@/server/cabinet/priority";
import type { ComplaintStatus } from "@/server/cabinet/queue";

const STATUS_CLASS: Record<ComplaintStatus, string> = {
  new: "bg-sky-100 text-sky-800",
  in_progress: "bg-violet-100 text-violet-800",
  answered: "bg-emerald-50 text-emerald-700",
  resolved: "bg-emerald-600 text-white",
  not_resolved: "bg-rose-100 text-rose-700",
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
          className="rounded-md border border-red-200 bg-red-50 px-1.5 py-0.5 text-xs font-medium whitespace-nowrap text-red-700"
        >
          {reason === "amount" && amount !== null
            ? t("amount", { amount: Math.round(amount).toLocaleString("ru-RU").replace(/ /g, " ") })
            : t(reason)}
        </span>
      ))}
    </span>
  );
}
