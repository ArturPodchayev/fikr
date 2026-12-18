import { useTranslations } from "next-intl";
import type { ReplyCheck } from "@/server/ai/reply-check";

const POINTS = ["onPoint", "hasAction", "hasDeadline", "hasNextStep"] as const;

const TONE = {
  substantive: "border-emerald-200 bg-emerald-50 text-emerald-900",
  clarification: "border-sky-200 bg-sky-50 text-sky-900",
  formal: "border-amber-200 bg-amber-50 text-amber-900",
} as const;

const ICON = { substantive: "✅", clarification: "❓", formal: "⚠️" } as const;

/** AI-проверка ответа компании: метка, четыре пункта и «что это значит для вас». */
export function ReplyCheckView({ check }: { check: ReplyCheck }) {
  const t = useTranslations("web.replyCheck");
  return (
    <div className={`mt-3 flex flex-col gap-2 rounded-xl border p-3 text-sm ${TONE[check.verdict]}`}>
      <p className="font-semibold">
        {ICON[check.verdict]} {t(check.verdict)}
        <span className="ml-2 text-xs font-normal opacity-70">{t("aiNote")}</span>
      </p>
      <ul className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
        {POINTS.map((p) => (
          <li key={p} className={check[p] ? "" : "opacity-60"}>
            {check[p] ? "✓" : "✗"} {t(p)}
          </li>
        ))}
      </ul>
      {check.plainSummary ? <p>{t("meaning", { text: check.plainSummary })}</p> : null}
      {check.disputedAt ? <p className="text-xs opacity-70">{t("disputed")}</p> : null}
    </div>
  );
}
