import { useTranslations } from "next-intl";
import { amountUzs, riskReasons, type PriorityInput } from "@/server/cabinet/priority";
import type { ComplaintStatus } from "@/server/cabinet/queue";

/** Палитра DESIGN.md: янтарь — ждёт действия, изумруд — отвечено/решено, красный — плохо. */
const STATUS_CLASS: Record<ComplaintStatus, string> = {
  new: "bg-warn-soft text-warn",
  in_progress: "bg-surface-soft text-ink-soft",
  answered: "bg-ok-soft text-ok",
  resolved: "bg-ok-soft text-ok",
  not_resolved: "bg-danger-soft text-danger",
  escalated: "bg-danger-soft text-danger",
};

export function StatusPill({ status }: { status: ComplaintStatus }) {
  const t = useTranslations("cabinet.status");
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-[13px] font-medium whitespace-nowrap ${STATUS_CLASS[status]}`}>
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
          className="rounded-full bg-danger-soft px-2 py-0.5 text-xs font-medium whitespace-nowrap text-danger"
        >
          {reason === "amount" && amount !== null
            ? t("amount", { amount: Math.round(amount).toLocaleString("ru-RU").replace(/ /g, " ") })
            : t(reason)}
        </span>
      ))}
    </span>
  );
}
