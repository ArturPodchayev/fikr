"use client";

import { useActionState, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { loginAction, type LoginState } from "@/app/[locale]/cabinet/actions";

const inputClass =
  "h-12 w-full rounded-[10px] border border-line-strong bg-surface-soft px-3.5 text-[15px] font-normal text-foreground outline-none transition-colors placeholder:text-ink-faint hover:border-ink-faint focus:border-accent";

export function LoginForm({ next = "" }: { next?: string }) {
  const t = useTranslations("cabinet.login");
  const locale = useLocale();
  const [state, action, pending] = useActionState<LoginState, FormData>(loginAction, {});
  const [shown, setShown] = useState(false);

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="next" value={next} />
      <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-soft">
        {t("email")}
        {/* type=text, а не email: логин похож на почту, но мобильная клавиатура
            с «@» тут не мешает, а браузерная проверка формата — мешает. */}
        <input
          name="email"
          type="text"
          inputMode="email"
          required
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          placeholder={t("emailPlaceholder")}
          defaultValue={state.email}
          aria-invalid={state.error ? true : undefined}
          className={inputClass}
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-soft">
        {t("password")}
        <span className="relative">
          <input
            name="password"
            type={shown ? "text" : "password"}
            required
            autoComplete="current-password"
            aria-invalid={state.error ? true : undefined}
            className={`${inputClass} pr-12`}
          />
          <button
            type="button"
            onClick={() => setShown((v) => !v)}
            aria-pressed={shown}
            className="pr absolute inset-y-0 right-0 grid w-12 place-items-center text-ink-faint hover:text-foreground"
          >
            <svg viewBox="0 0 24 24" aria-hidden className="size-5" fill="none" stroke="currentColor" strokeWidth={1.7}>
              <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
              <circle cx="12" cy="12" r="3" />
              {shown ? null : <path d="M4 4l16 16" strokeLinecap="round" />}
            </svg>
            <span className="sr-only">{shown ? t("hide") : t("show")}</span>
          </button>
        </span>
      </label>
      {state.error ? (
        <p role="alert" className="rounded-[10px] bg-danger-soft px-3.5 py-2.5 text-sm font-semibold text-danger">
          {t("invalid")}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="pr mt-1 h-12 rounded-[10px] bg-primary px-5 text-[15px] font-semibold text-primary-ink disabled:opacity-60"
      >
        {pending ? "…" : t("submit")}
      </button>
    </form>
  );
}
