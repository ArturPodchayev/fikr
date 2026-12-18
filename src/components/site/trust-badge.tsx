import { useTranslations } from "next-intl";
import type { TrustLevel } from "@/server/identity/trust";

/** 🔵 «Номер подтверждён» / ✅ «Личность подтверждена (MyID)»; у telegram бейджа нет. */
export function TrustBadge({ level, demo = false }: { level: TrustLevel; demo?: boolean }) {
  const t = useTranslations("web.trust");
  if (level === "telegram") return null;
  const myid = level === "myid";
  return (
    <span
      title={myid ? t("myidHint") : t("phoneHint")}
      className={
        myid
          ? "inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800"
          : "inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-800"
      }
    >
      {myid ? `✅ ${t("myid")}` : `🔵 ${t("phone")}`}
      {myid && demo ? <span className="rounded bg-amber-100 px-1 text-[10px] uppercase text-amber-800">{t("demo")}</span> : null}
    </span>
  );
}
