"use client";

import { useActionState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { magicLinkAction, type MagicState } from "@/app/[locale]/cabinet/auth-actions";

/** Ссылка-вход на почту со страницы входа. Показывается, только если почта настроена. */
export function MagicLinkForm({ minutes, next = "" }: { minutes: number; next?: string }) {
  const t = useTranslations("cabinet.login");
  const locale = useLocale();
  const [state, action, pending] = useActionState<MagicState, FormData>(magicLinkAction, {});

  if (state.status === "sent") {
    return (
      <p role="status" className="rounded-[10px] border border-line bg-surface-soft px-4 py-3 text-sm font-semibold text-foreground">
        {t("emailSent", { minutes })}
      </p>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-2.5">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="next" value={next} />
      <p className="text-sm text-ink-soft">{t("emailLead")}</p>
      <input
        name="email"
        type="email"
        required
        autoComplete="email"
        defaultValue={state.email}
        placeholder={t("email")}
        className="rounded-[10px] border border-line-strong px-3 py-2 outline-none focus:border-foreground"
      />
      {state.status === "failed" || state.status === "unavailable" ? (
        <p role="alert" className="text-sm text-red-600">
          {t("emailFailed")}
        </p>
      ) : null}
      {state.status === "invalid" ? (
        <p role="alert" className="text-sm text-red-600">
          {t("badEmail")}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="pr h-11 rounded-[10px] border border-line-strong bg-surface px-5 font-semibold disabled:opacity-60"
      >
        {t("emailSubmit")}
      </button>
    </form>
  );
}
