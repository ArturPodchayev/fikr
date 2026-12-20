"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { feedbackAction, type FeedbackState } from "@/app/[locale]/cabinet/actions";

/**
 * Кнопка «Фидбек» в шапке кабинета: что полезно, чего не хватает, оценка 1–5.
 * В шапке она стоит дважды — в меню телефона и в ряду на широком экране, —
 * поэтому метку для тура несёт только видимая на этой ширине копия.
 */
export function FeedbackButton({ tour = false }: { tour?: boolean }) {
  const t = useTranslations("cabinet.feedback");
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, action, pending] = useActionState<FeedbackState, FormData>(feedbackAction, {});

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
  }, [open]);

  return (
    <>
      <button
        data-tour={tour ? "feedback" : undefined}
        type="button"
        onClick={() => setOpen(true)}
        className="pr rounded-[10px] border border-line bg-surface px-3.5 py-2 text-sm font-semibold text-ink-soft hover:text-foreground"
      >
        {t("button")}
      </button>
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        className="cab m-auto w-[min(28rem,calc(100vw-2rem))] rounded-[12px] border border-line bg-surface p-5 text-foreground shadow-raised backdrop:bg-black/40"
      >
        <h2 className="text-lg font-semibold tracking-[-0.02em]">{t("title")}</h2>
        {state.status === "sent" ? (
          <>
            <p className="mt-2 text-sm font-semibold text-ok">{t("sent")}</p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="pr mt-4 h-11 rounded-[10px] bg-primary px-5 font-semibold text-primary-ink"
            >
              {t("close")}
            </button>
          </>
        ) : (
          <form action={action} className="mt-2 flex flex-col gap-3">
            <p className="text-sm text-ink-soft">{t("lead")}</p>
            <label className="flex flex-col gap-1.5 text-sm font-semibold">
              {t("useful")}
              <textarea
                name="useful"
                rows={2}
                className="rounded-[10px] border border-line-strong bg-surface px-3 py-2 font-normal outline-none focus:border-foreground"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold">
              {t("missing")}
              <textarea
                name="missing"
                rows={2}
                className="rounded-[10px] border border-line-strong bg-surface px-3 py-2 font-normal outline-none focus:border-foreground"
              />
            </label>
            <fieldset className="flex flex-wrap items-center gap-2">
              <legend className="mb-1 text-sm font-semibold">{t("score")}</legend>
              {[1, 2, 3, 4, 5].map((n) => (
                <label key={n} className="pr cursor-pointer">
                  <input type="radio" name="score" value={n} className="peer sr-only" />
                  <span className="grid size-9 place-items-center rounded-[10px] bg-surface-soft text-sm font-semibold peer-checked:bg-foreground peer-checked:text-background">
                    {n}
                  </span>
                </label>
              ))}
            </fieldset>
            {state.status === "empty" ? (
              <p role="alert" className="text-sm text-danger">
                {t("empty")}
              </p>
            ) : null}
            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={pending}
                className="pr h-11 rounded-[10px] bg-primary px-5 font-semibold text-primary-ink disabled:opacity-60"
              >
                {t("submit")}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="pr text-sm font-semibold text-ink-faint hover:text-foreground"
              >
                {t("close")}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}
