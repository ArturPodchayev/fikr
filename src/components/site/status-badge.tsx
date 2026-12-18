import { useTranslations } from "next-intl";
import type { ComplaintStatus } from "@/server/public/complaints";

const STYLES: Record<ComplaintStatus, string> = {
  new: "bg-stone-100 text-stone-700",
  in_progress: "bg-sky-50 text-sky-700",
  answered: "bg-indigo-50 text-indigo-700",
  resolved: "bg-emerald-50 text-emerald-700",
  not_resolved: "bg-rose-50 text-rose-700",
  escalated: "bg-amber-50 text-amber-800",
};

export function StatusBadge({ status }: { status: ComplaintStatus }) {
  const t = useTranslations("web.status");
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${STYLES[status]}`}>
      {t(status)}
    </span>
  );
}
