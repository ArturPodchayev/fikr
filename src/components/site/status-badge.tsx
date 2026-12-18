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

/** Плашка демо-данных: выдуманная жалоба не должна выглядеть настоящей. */
export function DemoBadge() {
  const t = useTranslations("web.demo");
  return (
    <span
      title={t("note")}
      className="rounded-full border border-dashed border-stone-400 px-2.5 py-0.5 text-xs font-medium uppercase tracking-wide text-stone-500"
    >
      {t("badge")}
    </span>
  );
}

export function StatusBadge({ status }: { status: ComplaintStatus }) {
  const t = useTranslations("web.status");
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${STYLES[status]}`}>
      {t(status)}
    </span>
  );
}
