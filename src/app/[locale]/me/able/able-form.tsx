"use client";

import { useActionState, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { getWebApp, TMA_FLAG } from "@/components/site/tma-bridge";
import type { AbleErrorCode } from "@/server/identity/able-id";
import { startAble, type AbleFormState } from "./actions";

type PollResult = { status: "passed" | "failed"; error: AbleErrorCode | null };

const noopSubscribe = () => () => {};
const readTmaFlag = () => sessionStorage.getItem(TMA_FLAG) === "1";

/**
 * Форма Able ID. Сайт: переход на страницу проверки.
 * Mini App: ссылка открывается во внешнем браузере (Telegram.WebApp.openLink) —
 * в WebView камера работает нестабильно, — а здесь ждём результат опросом статуса.
 */
export function AbleForm({ locale }: { locale: string }) {
  const t = useTranslations("web.able");
  const [state, action, pending] = useActionState<AbleFormState, FormData>(startAble, {});
  const tma = useSyncExternalStore(noopSubscribe, readTmaFlag, () => false);
  const [result, setResult] = useState<PollResult | null>(null);
  const opened = useRef(false);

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
    return <p className="font-medium text-brand-strong">{t("result.doneText")}</p>;
  }
  if (result?.status === "failed") {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-danger">{t(`errors.${result.error ?? "unavailable"}`)}</p>
        <button
          onClick={() => window.location.reload()}
          className="self-start rounded-xl border border-line px-4 py-2 text-sm font-medium hover:bg-surface-soft"
        >
          {t("result.retry")}
        </button>
      </div>
    );
  }
  if (waiting) {
    return (
      <p className="flex items-center gap-2 text-ink-soft">
        <span className="inline-block size-2 animate-pulse rounded-full bg-brand" aria-hidden />
        {t("tmaWaiting")}
      </p>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="channel" value={tma ? "tma" : "web"} />
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        {t("pinfl")}
        <input
          name="pinfl"
          inputMode="numeric"
          autoComplete="off"
          pattern="\d{14}"
          maxLength={14}
          required
          className="rounded-xl border border-line bg-surface px-3 py-2.5 text-base tabular-nums shadow-card focus:outline-none"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        {t("birthDate")}
        <input
          name="birthDate"
          inputMode="numeric"
          autoComplete="bday"
          placeholder={t("birthDateHint")}
          pattern="\d{2}\.\d{2}\.\d{4}"
          required
          className="rounded-xl border border-line bg-surface px-3 py-2.5 text-base tabular-nums shadow-card focus:outline-none"
        />
      </label>
      <label className="flex items-start gap-2.5 text-sm text-ink-soft">
        <input type="checkbox" name="consent" required className="mt-0.5 size-4 accent-[#047857]" />
        {t("consent")}
      </label>
      {tma ? <p className="text-sm text-ink-faint">{t("tmaHint")}</p> : null}
      {state.error ? <p className="text-sm text-danger">{t(`errors.${state.error}`)}</p> : null}
      <button
        disabled={pending}
        className="rounded-xl bg-brand px-4 py-3 font-semibold text-white transition-colors hover:bg-brand-strong disabled:opacity-60"
      >
        {pending ? t("opening") : t("submit")}
      </button>
    </form>
  );
}
