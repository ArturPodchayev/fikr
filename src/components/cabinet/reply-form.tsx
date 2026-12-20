"use client";

import { useActionState, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { checkDraftAction, draftReplyAction, replyAction, type ReplyState } from "@/app/[locale]/cabinet/actions";
import type { DraftCheck } from "@/server/cabinet/complaint";

/**
 * Ответ на жалобу: публично или в личку, с AI-черновиком и шаблонами.
 * Черновик попадает в textarea — сотрудник обязательно видит и правит текст.
 */
export function ReplyForm({
  number,
  companyName,
  templates,
}: {
  number: number;
  companyName: string;
  templates: { id: string; title: string; body: string }[];
}) {
  const t = useTranslations("cabinet.reply");
  const locale = useLocale();
  const [text, setText] = useState("");
  const [fromAiDraft, setFromAiDraft] = useState(false);
  const [draftNote, setDraftNote] = useState<"ready" | "template" | null>(null);
  const [drafting, startDrafting] = useTransition();
  const tc = useTranslations("cabinet.replyCheck");
  const tv = useTranslations("web.replyCheck");
  const [checked, setChecked] = useState<{ text: string; result: DraftCheck | null } | null>(null);
  const [checking, startChecking] = useTransition();
  const runCheck = () =>
    startChecking(async () => {
      const result = await checkDraftAction(number, text);
      setChecked({ text, result });
    });
  const [state, action, sending] = useActionState<ReplyState, FormData>(async (prev, form) => {
    const result = await replyAction(prev, form);
    // Ответ ушёл — очищаем форму.
    if (result.status === "sent") {
      setText("");
      setFromAiDraft(false);
      setDraftNote(null);
      setChecked(null);
    }
    return result;
  }, {});

  const generate = () =>
    startDrafting(async () => {
      const draft = await draftReplyAction(number, locale);
      if (!draft) return;
      setText(draft.text);
      setFromAiDraft(true);
      setDraftNote(draft.source === "llm" ? "ready" : "template");
    });

  const insertTemplate = (id: string) => {
    const template = templates.find((tpl) => tpl.id === id);
    if (!template) return;
    setText(template.body.replaceAll("{number}", String(number)).replaceAll("{company}", companyName));
    setFromAiDraft(false);
    setDraftNote(null);
  };

  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="number" value={number} />
      <input type="hidden" name="fromAiDraft" value={fromAiDraft ? "1" : "0"} />
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={generate}
          disabled={drafting || sending}
          className="rounded-[10px] border border-line-strong bg-surface px-3 py-1.5 text-sm font-semibold text-foreground hover:bg-surface-soft disabled:opacity-60"
        >
          {drafting ? t("aiDrafting") : t("aiDraft")}
        </button>
        {templates.length ? (
          <select
            value=""
            onChange={(e) => insertTemplate(e.target.value)}
            className="rounded-[10px] border border-line bg-surface px-2 py-1.5 text-sm"
          >
            <option value="">{t("templates")}</option>
            {templates.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {tpl.title}
              </option>
            ))}
          </select>
        ) : null}
      </div>
      {draftNote ? (
        <p className="text-xs text-ink-faint">{draftNote === "ready" ? t("aiReady") : t("aiTemplate")}</p>
      ) : null}
      <textarea
        name="body"
        required
        minLength={10}
        maxLength={4000}
        rows={7}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={t("placeholder")}
        className="w-full rounded-[10px] border border-line-strong px-3 py-2 text-sm outline-none focus:border-foreground"
      />
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={runCheck}
          disabled={checking || sending || text.trim().length < 10}
          className="rounded-[10px] border border-line-strong px-3 py-1.5 text-sm font-medium hover:bg-surface-soft disabled:opacity-60"
        >
          {checking ? tc("checking") : tc("check")}
        </button>
        {checked && checked.text === text ? (
          checked.result ? (
            <span className="inline-flex items-center gap-1.5 text-sm">
              <VerdictIcon verdict={checked.result.verdict} />
              <b className="font-semibold">{tv(checked.result.verdict)}</b>
              {checked.result.verdict === "substantive" ? ` — ${tc("ok")}` : null}
            </span>
          ) : (
            <span className="text-sm text-ink-faint">{tc("unavailable")}</span>
          )
        ) : null}
      </div>
      {checked && checked.text === text && checked.result?.verdict === "data_request" ? (
        <p className="flex items-center gap-1.5 rounded-[10px] bg-danger-soft p-2.5 text-sm font-semibold text-danger">
          <VerdictIcon verdict="data_request" />
          {tc("sensitive")}
        </p>
      ) : null}
      {checked && checked.text === text && checked.result?.missing.length ? (
        <ul className="list-disc pl-5 text-sm text-warn">
          {checked.result.missing.map((m) => (
            <li key={m}>{m === "onPoint" ? tc("missingOnPoint") : tc("missingActionOrDeadline")}</li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-1.5 text-sm">
          <input type="radio" name="visibility" value="public" defaultChecked className="accent-[var(--foreground)]" />
          {t("public")}
        </label>
        <label className="flex items-center gap-1.5 text-sm">
          <input type="radio" name="visibility" value="private" className="accent-[var(--foreground)]" />
          {t("private")}
        </label>
        <button
          type="submit"
          disabled={sending || drafting}
          className="pr ml-auto h-11 rounded-[10px] bg-primary px-5 text-sm font-semibold text-primary-ink disabled:opacity-60"
        >
          {sending ? t("sending") : t("submit")}
        </button>
      </div>
      <p className="text-xs text-ink-faint">{t("privateHint")}</p>
      {state.status === "sent" ? (
        <p role="status" className="text-sm font-medium text-ok">
          {t("sent")}
        </p>
      ) : state.status ? (
        <p role="alert" className="text-sm text-red-600">
          {state.status === "tooShort" ? t("tooShort") : t("error")}
        </p>
      ) : null}
    </form>
  );
}

/** Вердикт проверки ответа — нарисованным значком, не эмодзи: это веб, а не бот. */
function VerdictIcon({ verdict }: { verdict: string }) {
  const tone =
    verdict === "substantive"
      ? "text-ok"
      : verdict === "clarification"
        ? "text-ink-soft"
        : verdict === "data_request"
          ? "text-danger"
          : "text-warn";
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      className={`size-4 shrink-0 ${tone}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="8.5" />
      {verdict === "substantive" ? (
        <path d="m8.5 12.3 2.4 2.4 4.6-5" />
      ) : verdict === "clarification" ? (
        <path d="M9.8 9.6a2.3 2.3 0 1 1 2.9 2.6v1.3M12 16.6h.01" />
      ) : verdict === "data_request" ? (
        <path d="M8.5 12h7" />
      ) : (
        <path d="M12 8v4.6M12 16.4h.01" />
      )}
    </svg>
  );
}
