"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { requestAccessAction, type RequestState } from "@/app/[locale]/business/actions";

const FIELD =
  "h-12 rounded-[10px] border border-line-strong bg-surface px-3.5 text-base outline-none placeholder:text-ink-faint focus:border-foreground";

/** Заявка на доступ в кабинет: компания, имя, Telegram. */
export function BusinessForm({ botUrl }: { botUrl: string | null }) {
  const t = useTranslations("web.business");
  const [state, action, pending] = useActionState<RequestState, FormData>(requestAccessAction, {});

  if (state.status === "sent") {
    return (
      <div className="flex flex-col items-start gap-3 rounded-xl border border-line bg-surface p-6">
        <p className="text-xl font-extrabold tracking-[-0.02em]">{t("formSent")}</p>
        <p className="text-pretty text-ink-soft">
          {t("formSentLead", { telegram: state.telegram ?? "" })}
        </p>
        {botUrl ? (
          <a href={botUrl} className="pr font-bold text-accent hover:underline">
            {t("formBot")}
          </a>
        ) : null}
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      {/* Ловушка для ботов: людям не видна и не доступна с клавиатуры. */}
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden
        className="pointer-events-none absolute size-0 opacity-0"
      />
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        {t("formCompany")}
        <input
          name="company"
          required
          maxLength={120}
          defaultValue={state.company}
          placeholder={t("formCompanyPlaceholder")}
          autoComplete="organization"
          className={`${FIELD} font-normal`}
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        {t("formName")}
        <input
          name="name"
          required
          maxLength={120}
          defaultValue={state.name}
          autoComplete="name"
          className={`${FIELD} font-normal`}
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        {t("formTelegram")}
        <input
          name="telegram"
          required
          maxLength={120}
          defaultValue={state.telegram}
          placeholder="@username"
          className={`${FIELD} font-normal`}
        />
        <span className="text-xs font-normal text-ink-faint">{t("formTelegramHint")}</span>
      </label>
      {state.error ? (
        <p role="alert" className="text-sm font-semibold text-danger">
          {t(ERRORS[state.error])}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="pr h-[52px] rounded-full bg-primary px-6 text-base font-bold text-primary-ink disabled:opacity-60"
      >
        {pending ? t("formSending") : t("formSubmit")}
      </button>
    </form>
  );
}

const ERRORS = {
  company: "errorCompany",
  name: "errorName",
  telegram: "errorTelegram",
  limited: "errorLimited",
  failed: "errorFailed",
  closed: "closed",
} as const;
