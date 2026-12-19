import { useTranslations } from "next-intl";
import type { TrustLevel } from "@/server/identity/trust";
import { Check } from "./icons";

/** «Номер подтверждён» / «Личность подтверждена» (MyID, Able ID); у telegram бейджа нет. */
export function TrustBadge({ level, demo = false }: { level: TrustLevel; demo?: boolean }) {
  const t = useTranslations("web.trust");
  if (level === "telegram") return null;
  const strong = level === "myid" || level === "able";
  return (
    <span
      title={level === "able" ? t("ableHint") : level === "myid" ? t("myidHint") : t("phoneHint")}
      className={
        strong
          ? "inline-flex items-center gap-1 rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-medium text-brand-strong"
          : "inline-flex items-center gap-1 rounded-full border border-line bg-surface-soft px-2.5 py-0.5 text-xs font-medium text-stone-600"
      }
    >
      <Check className="size-3" />
      {level === "able" ? t("able") : level === "myid" ? t("myid") : t("phone")}
      {level === "myid" && demo ? (
        <span className="rounded bg-amber-100 px-1 text-[10px] uppercase text-amber-800">{t("demo")}</span>
      ) : null}
    </span>
  );
}
