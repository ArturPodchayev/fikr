import { useTranslations } from "next-intl";
import type { ReplyCheck } from "@/server/ai/reply-check";
import { Check, Cross, Minus, Question } from "./icons";

const POINTS = ["onPoint", "hasAction", "hasDeadline", "hasNextStep"] as const;

const TONE = {
  substantive: "border-line bg-ok-soft text-ok",
  clarification: "border-line bg-surface-soft text-ink-soft",
  formal: "border-line bg-warn-soft text-warn",
  data_request: "border-line bg-danger-soft text-danger",
} as const;

const ICON = {
  substantive: <Check className="size-4 text-ok" />,
  clarification: <Question className="size-4 text-ink-faint" />,
  formal: <Minus className="size-4 text-warn" />,
  data_request: <Cross className="size-4 text-danger" />,
} as const;

/** AI-проверка ответа компании: метка, четыре пункта и «что это значит для вас». */
export function ReplyCheckView({ check }: { check: ReplyCheck }) {
  const t = useTranslations("web.replyCheck");
  return (
    <div className={`mt-3 flex flex-col gap-2 rounded-[10px] border p-3.5 text-sm ${TONE[check.verdict]}`}>
      <p className="flex items-center gap-1.5 font-semibold">
        {ICON[check.verdict]}
        {t(check.verdict)}
        <span className="ml-1 text-xs font-normal opacity-70">{t("aiNote")}</span>
      </p>
      <ul className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
        {POINTS.map((p) => (
          <li key={p} className={`flex items-center gap-1.5 ${check[p] ? "" : "opacity-55"}`}>
            {check[p] ? (
              <Check className="size-3.5 shrink-0" />
            ) : (
              <Cross className="size-3.5 shrink-0" />
            )}
            {t(p)}
          </li>
        ))}
      </ul>
      {check.plainSummary ? <p className="text-pretty">{t("meaning", { text: check.plainSummary })}</p> : null}
      {/* Главное предупреждение автору: ПДн в чат не отправляют, даже если просит «банк». */}
      {check.asksSensitiveData ? (
        <p className="flex gap-2 rounded-lg bg-danger-soft p-2.5 text-pretty font-semibold text-danger">
          <svg viewBox="0 0 16 16" fill="none" aria-hidden className="mt-0.5 size-4 flex-none">
            <path
              d="M8 2.2 14.2 13H1.8L8 2.2ZM8 6.4v3.2M8 11.3v.1"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          {t("sensitiveWarning")}
        </p>
      ) : null}
      {check.disputedAt ? <p className="text-xs opacity-70">{t("disputed")}</p> : null}
    </div>
  );
}
