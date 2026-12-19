import { useTranslations } from "next-intl";
import type { TrustLevel } from "@/server/identity/trust";
import { Check } from "./icons";

/** «Номер подтверждён» / «Личность подтверждена» (Able ID); у telegram бейджа нет. */
export function TrustBadge({ level }: { level: TrustLevel }) {
  const t = useTranslations("web.trust");
  if (level === "telegram") return null;
  const strong = level === "able";
  return (
    <span
      title={level === "able" ? t("ableHint") : t("phoneHint")}
      className={
        strong
          ? "inline-flex flex-none items-center gap-1 whitespace-nowrap rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-medium text-brand-strong"
          : "inline-flex flex-none items-center gap-1 whitespace-nowrap rounded-full border border-line bg-surface-soft px-2.5 py-0.5 text-xs font-medium text-stone-600"
      }
    >
      <Check className="size-3" />
      {level === "able" ? t("able") : t("phone")}
    </span>
  );
}
