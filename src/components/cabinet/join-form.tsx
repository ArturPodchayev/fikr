"use client";

import { useActionState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { joinEmailAction, type JoinState } from "@/app/[locale]/cabinet/auth-actions";

/** Приём приглашения почтой: имя + адрес, дальше вход по ссылке из письма. */
export function JoinByEmailForm({
  token,
  minutes,
  hours,
}: {
  token: string;
  minutes: number;
  hours: number;
}) {
  const t = useTranslations("cabinet.join");
  const locale = useLocale();
  const [state, action, pending] = useActionState<JoinState, FormData>(joinEmailAction, {});

  if (state.status === "sent") {
    return (
      <p role="status" className="rounded-2xl bg-brand-soft px-4 py-3 text-sm font-semibold text-accent">
        {t("sent", { email: state.email ?? "", minutes })}
      </p>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="token" value={token} />
      <p className="text-sm text-stone-600">{t("emailHint")}</p>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        {t("name")}
        <input
          name="name"
          autoComplete="name"
          className="rounded-lg border border-stone-300 px-3 py-2 font-normal outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        {t("email")}
        <input
          name="email"
          type="email"
          required
          autoComplete="email"
          defaultValue={state.email}
          className="rounded-lg border border-stone-300 px-3 py-2 font-normal outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
        />
      </label>
      {state.error ? (
        <p role="alert" className="text-sm text-red-600">
          {state.error === "invalid" ? t("badEmail") : t(`error.${state.error}`, { hours })}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="pr rounded-full bg-brand px-5 py-2 font-bold text-white disabled:opacity-60"
      >
        {t("emailSubmit")}
      </button>
    </form>
  );
}
