"use client";

import { useState, useTransition } from "react";
import { draftStoreReply } from "@/app/[locale]/cabinet/queue/store-actions";

export interface StoreReplyLabels {
  draft: string;
  drafting: string;
  failed: string;
  copy: string;
  copied: string;
  open: string;
}

/** Ответ на отзыв из стора: AI-черновик, копирование, переход в стор. */
export function StoreReply({ review, url, labels }: { review: string; url: string | null; labels: StoreReplyLabels }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();

  const make = () =>
    start(async () => {
      const text = await draftStoreReply(review);
      setFailed(!text);
      if (text) setDraft(text);
    });

  const copy = async () => {
    if (!draft) return;
    await navigator.clipboard.writeText(draft);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const btn =
    "rounded-[8px] border border-line-strong px-3 py-1.5 text-xs font-semibold transition-colors hover:border-foreground disabled:opacity-60";

  return (
    <div className="flex flex-col gap-2 pt-1">
      {draft !== null ? (
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          rows={4}
          className="w-full rounded-[10px] border border-line-strong bg-surface p-3 text-sm"
        />
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={make} disabled={pending} className={btn}>
          {pending ? labels.drafting : labels.draft}
        </button>
        {draft ? (
          <button type="button" onClick={copy} className={btn}>
            {copied ? labels.copied : labels.copy}
          </button>
        ) : null}
        {url ? (
          <a href={url} target="_blank" rel="noreferrer" className={`${btn} text-accent`}>
            {labels.open}
          </a>
        ) : null}
        {failed ? <span className="text-xs text-ink-faint">{labels.failed}</span> : null}
      </div>
    </div>
  );
}
