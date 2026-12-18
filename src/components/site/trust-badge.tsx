import { useTranslations } from "next-intl";
import type { TrustLevel } from "@/server/identity/trust";
import { Check } from "./icons";

/** «Номер подтверждён» / «Личность подтверждена (MyID)»; у telegram бейджа нет. */
export function TrustBadge({ level, demo = false }: { level: TrustLevel; demo?: boolean }) {
  const t = useTranslations("web.trust");
  if (level === "telegram") return null;
  const myid = level === "myid";
  return (
    <span
      title={myid ? t("myidHint") : t("phoneHint")}
      className={
        myid
          ? "inline-flex items-center gap-1 rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-medium text-brand-strong"
          : "inline-flex items-center gap-1 rounded-full border border-line bg-surface-soft px-2.5 py-0.5 text-xs font-medium text-stone-600"
      }
    >
      <Check className="size-3" />
      {myid ? t("myid") : t("phone")}
      {myid && demo ? (
        <span className="rounded bg-amber-100 px-1 text-[10px] uppercase text-amber-800">{t("demo")}</span>
      ) : null}
    </span>
  );
}
