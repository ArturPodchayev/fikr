"use client";

import { useActionState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { loginAction, type LoginState } from "@/app/[locale]/cabinet/actions";

export function LoginForm({ next = "" }: { next?: string }) {
  const t = useTranslations("cabinet.login");
  const locale = useLocale();
  const [state, action, pending] = useActionState<LoginState, FormData>(loginAction, {});

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="next" value={next} />
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        {t("email")}
        <input
          name="email"
          type="email"
          required
          autoComplete="username"
          defaultValue={state.email}
          className="rounded-lg border border-stone-300 px-3 py-2 font-normal outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        {t("password")}
        <input
          name="password"
          type="password"
          required
          autoComplete="current-password"
          className="rounded-lg border border-stone-300 px-3 py-2 font-normal outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
        />
      </label>
      {state.error ? (
        <p role="alert" className="text-sm text-red-600">
          {t("invalid")}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="pr h-11 rounded-[10px] bg-primary px-5 font-semibold text-primary-ink disabled:opacity-60"
      >
        {t("submit")}
      </button>
    </form>
  );
}
