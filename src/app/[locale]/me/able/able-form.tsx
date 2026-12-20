"use client";

import { useActionState, useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { getWebApp } from "@/components/site/tma-bridge";
import { useIsTma, useTmaMainButton } from "@/components/site/tma-main";
import { BIRTH_DATE_PLACEHOLDER, birthDateError, maskBirthDate } from "@/lib/birth-date";
import type { AbleErrorCode } from "@/server/identity/able-id";
import { startAble, type AbleFormState } from "./actions";

type PollResult = { status: "passed" | "failed"; error: AbleErrorCode | null };

const FIELD =
  "h-12 rounded-[10px] border border-line-strong bg-surface px-4 text-base tabular-nums outline-none focus:border-accent";

/**
 * Форма Able ID. Сайт: переход на страницу проверки.
 * Mini App: ссылка открывается во внешнем браузере (Telegram.WebApp.openLink) —
 * в WebView камера работает нестабильно, — а здесь ждём результат опросом статуса.
 */
export function AbleForm({ locale }: { locale: string }) {
  const t = useTranslations("web.able");
  const [state, action, pending] = useActionState<AbleFormState, FormData>(startAble, {});
  const tma = useIsTma();
  const [result, setResult] = useState<PollResult | null>(null);
  const [birthDate, setBirthDate] = useState("");
  const [consent, setConsent] = useState(false);
  const [policy, setPolicy] = useState(false);
  const opened = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);

  const dateError = birthDate ? birthDateError(birthDate) : null;
  const ready = consent && dateError === null && birthDate.length > 0;
  const submit = useCallback(() => formRef.current?.requestSubmit(), []);
  useTmaMainButton(tma ? { label: t("submit"), onClick: submit, enabled: ready, loading: pending } : null);

  // Открываем проверку один раз: web — текущая вкладка, tma — внешний браузер.
  useEffect(() => {
    if (!state.fullUrl || opened.current) return;
    opened.current = true;
    if (tma) {
      const tg = getWebApp();
      if (tg?.openLink) tg.openLink(state.fullUrl);
      else window.open(state.fullUrl, "_blank");
    } else {
      window.location.assign(state.fullUrl);
    }
  }, [state.fullUrl, tma]);

  const waiting = tma && Boolean(state.fullUrl) && result === null;

  // Mini App: опрос статуса, пока пользователь проходит проверку в браузере.
  useEffect(() => {
    if (!waiting) return;
    const started = Date.now();
    const timer = setInterval(async () => {
      if (Date.now() - started > 11 * 60 * 1000) return clearInterval(timer);
      const res = await fetch("/api/able/status", { cache: "no-store" }).catch(() => null);
      if (!res?.ok) return;
      const body = (await res.json()) as { status: string; error?: AbleErrorCode | null };
      if (body.status === "passed") {
        clearInterval(timer);
        setResult({ status: "passed", error: null });
      } else if (body.status === "failed" || body.status === "expired") {
        clearInterval(timer);
        setResult({ status: "failed", error: body.error ?? "unavailable" });
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [waiting]);

  if (result?.status === "passed") {
    return <p className="font-semibold text-ok">{t("result.doneText")}</p>;
  }
  if (result?.status === "failed") {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-danger">{t(`errors.${result.error ?? "unavailable"}`)}</p>
        <button
          onClick={() => window.location.reload()}
          className="pr inline-flex h-11 items-center self-start rounded-[10px] border border-line-strong bg-surface px-4 text-sm font-semibold"
        >
          {t("result.retry")}
        </button>
      </div>
    );
  }
  if (waiting) {
    return (
      <p className="flex items-center gap-2 text-ink-soft">
        <span className="inline-block size-2 animate-pulse rounded-full bg-ink-faint" aria-hidden />
        {t("tmaWaiting")}
      </p>
    );
  }

  return (
    <>
      <form ref={formRef} action={action} className="flex flex-col gap-4">
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="channel" value={tma ? "tma" : "web"} />
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">{t("pinfl")}</span>
          <input
            name="pinfl"
            inputMode="numeric"
            autoComplete="off"
            pattern="\d{14}"
            maxLength={14}
            required
            className={FIELD}
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">{t("birthDate")}</span>
          <input
            name="birthDate"
            inputMode="numeric"
            autoComplete="bday"
            placeholder={BIRTH_DATE_PLACEHOLDER}
            value={birthDate}
            onChange={(e) => setBirthDate(maskBirthDate(e.target.value, birthDate))}
            pattern="\d{2}\.\d{2}\.\d{4}"
            required
            className={FIELD}
          />
          {dateError && dateError !== "incomplete" ? (
            <span className="text-xs text-danger">{t(`date.${dateError}`)}</span>
          ) : null}
        </label>
        <label className="flex items-start gap-2.5 text-sm text-ink-soft">
          <input
            type="checkbox"
            name="consent"
            required
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            className="mt-0.5 size-5 accent-[var(--brand)]"
          />
          <span>
            {t("consent")}{" "}
            <button type="button" onClick={() => setPolicy(true)} className="font-semibold text-accent underline">
              {t("policyLink")}
            </button>
          </span>
        </label>
        {state.error ? <p className="text-sm text-danger">{t(`errors.${state.error}`)}</p> : null}
        {tma ? null : (
          <button
            disabled={pending}
            className="pr h-11 rounded-[10px] bg-primary px-6 text-base font-semibold text-primary-ink disabled:opacity-60"
          >
            {pending ? t("opening") : t("submit")}
          </button>
        )}
        {tma ? <p className="text-xs text-ink-faint">{t("tmaHint")}</p> : null}
      </form>

      {policy ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t("policyTitle")}
          onClick={() => setPolicy(false)}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 sm:items-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="in flex w-full max-w-md flex-col gap-3 rounded-[10px] border border-line bg-surface p-5"
          >
            <h2 className="text-lg font-extrabold tracking-[-0.02em]">{t("policyTitle")}</h2>
            <ul className="flex flex-col gap-1.5 text-sm text-ink-soft">
              <li>{t("policyKeep")}</li>
              <li>{t("policyDrop")}</li>
              <li>{t("policyShare")}</li>
            </ul>
            <button
              type="button"
              onClick={() => setPolicy(false)}
              className="pr mt-1 h-11 self-stretch rounded-[10px] border border-line-strong bg-surface text-sm font-semibold"
            >
              {t("policyClose")}
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
