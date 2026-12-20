"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { createInviteAction, type InviteState } from "@/app/[locale]/cabinet/actions";

/**
 * Выписка приглашения. Ссылку показываем один раз, прямо здесь: в базе лежит
 * только её sha256, второй раз показать нечего.
 */
export function InvitePanel({ hours }: { hours: number }) {
  const t = useTranslations("cabinet.team");
  const tr = useTranslations("cabinet.role");
  const [state, action, pending] = useActionState<InviteState, FormData>(createInviteAction, {});

  return (
    <section className="rz flex flex-col gap-3 rounded-[12px] border border-line bg-surface p-5">
      <h2 className="text-lg font-semibold tracking-[-0.02em]">{t("inviteTitle")}</h2>
      <p className="text-sm text-ink-soft">{t("inviteLead", { hours })}</p>
      <form action={action} className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          {t("roleLabel")}
          <select
            name="role"
            defaultValue="agent"
            className="rounded-[10px] border border-line-strong bg-surface px-3 py-2 font-normal outline-none focus:border-foreground"
          >
            <option value="agent">{tr("agent")}</option>
            <option value="owner">{tr("owner")}</option>
          </select>
        </label>
        <button
          type="submit"
          disabled={pending}
          className="pr h-11 rounded-[10px] bg-primary px-5 font-semibold text-primary-ink disabled:opacity-60"
        >
          {t("invite")}
        </button>
      </form>
      {state.links?.length ? (
        <div className="flex flex-col gap-2 rounded-[10px] border border-line bg-surface-soft p-4">
          <p className="text-sm font-semibold text-foreground">{t("linksTitle")}</p>
          {state.links.map((link) => (
            <CopyRow key={link} link={link} />
          ))}
          <p className="text-xs text-ink-soft">{t("linksHint")}</p>
        </div>
      ) : null}
    </section>
  );
}

function CopyRow({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className="min-w-0 flex-1 break-all rounded-[10px] bg-surface px-3 py-2 text-xs">{link}</code>
      <button
        type="button"
        onClick={() => {
          navigator.clipboard.writeText(link).then(
            () => setCopied(true),
            () => setCopied(false),
          );
        }}
        className="pr h-11 rounded-[10px] bg-primary px-4 text-sm font-semibold text-primary-ink"
      >
        <svg
          viewBox="0 0 24 24"
          aria-hidden
          className="size-[18px]"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.7}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {copied ? (
            <path d="m5 12.5 4.2 4.2L19 7" />
          ) : (
            <>
              <rect x="9" y="9" width="11" height="11" rx="2.5" />
              <path d="M15 5.5A1.5 1.5 0 0 0 13.5 4h-7A2.5 2.5 0 0 0 4 6.5v7A1.5 1.5 0 0 0 5.5 15" />
            </>
          )}
        </svg>
      </button>
    </div>
  );
}
