"use client";

import { useActionState, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { VoiceInput, type VoiceInputLabels } from "@/components/site/voice-input";
import { getWebApp } from "@/components/site/tma-bridge";
import { useIsTma, useTmaMainButton } from "@/components/site/tma-main";
import { submitReviewAction } from "./actions";
import { MAX_TEXT_LENGTH, type NewComplaintState } from "./fields";
import { PHOTO_ACCEPT } from "./photo";

export interface CompanyOption {
  slug: string;
  name: string;
}

export interface NewFormLabels {
  company: string;
  companyPlaceholder: string;
  companyHint: string;
  companyNotFound: string;
  text: string;
  textPlaceholder: string;
  when: string;
  whenPlaceholder: string;
  ask: string;
  askPlaceholder: string;
  photo: string;
  photoHint: string;
  photoPick: string;
  photoClear: string;
  submit: string;
  sending: string;
  beforeSubmit: string;
  errors: Record<string, string>;
  needs: Record<string, string>;
  blocked: Record<string, string>;
  voice: VoiceInputLabels;
}

/** Поиск по названию и алиасам — тот же принцип, что в боте: начало слова важнее вхождения. */
function matchCompanies(query: string, companies: CompanyOption[]): CompanyOption[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const scored: { company: CompanyOption; score: number }[] = [];
  for (const company of companies) {
    const name = company.name.toLowerCase();
    const score = name === q ? 100 : name.startsWith(q) ? 60 : name.includes(q) ? 20 : 0;
    if (score > 0) scored.push({ company, score });
  }
  return scored
    .sort((a, b) => b.score - a.score || a.company.name.localeCompare(b.company.name))
    .slice(0, 6)
    .map((s) => s.company);
}

/**
 * Форма нового отзыва: компания, «что случилось?» с голосовым вводом (Kotib AI),
 * «когда» и «чего хотите». Отправка — server action, правила приёма общие с ботом.
 */
export function NewForm({
  locale,
  companies,
  preset,
  labels,
  botUrl,
  offer,
}: {
  locale: "uz" | "ru";
  companies: CompanyOption[];
  /** Компания со страницы которой пришли (?company=): поле заполнено сразу. */
  preset?: CompanyOption | null;
  labels: NewFormLabels;
  botUrl: string;
  /** Галочка согласия с офертой. null — пользователь текущую редакцию уже принял. */
  offer: { href: string; label: string; link: string; after: string; required: string } | null;
}) {
  const [state, action, pending] = useActionState<NewComplaintState, FormData>(submitReviewAction, {});
  const [text, setText] = useState(state.text ?? "");
  const [query, setQuery] = useState(state.companyQuery ?? preset?.name ?? "");
  const [slug, setSlug] = useState(state.companySlug ?? preset?.slug ?? "");
  const [picked, setPicked] = useState(Boolean(state.companySlug ?? preset));
  const [photoName, setPhotoName] = useState("");
  const photoRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const initDataRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  // В Mini App отправляет главная кнопка Telegram — своя кнопка в форме не нужна.
  const isTma = useIsTma();
  const submit = useCallback(() => formRef.current?.requestSubmit(), []);
  useTmaMainButton(isTma ? { label: labels.submit, onClick: submit, loading: pending } : null);

  // Скрипт Telegram подгружается асинхронно: значение проставляем после рендера,
  // чтобы не было расхождения с разметкой сервера.
  useEffect(() => {
    if (initDataRef.current) initDataRef.current.value = getWebApp()?.initData ?? "";
  });

  const found = useMemo(() => (picked ? [] : matchCompanies(query, companies)), [picked, query, companies]);
  const need = state.need ? labels.needs[state.need] : undefined;
  const blocked = state.blocked ? labels.blocked[state.blocked] : undefined;
  const error = state.error ? labels.errors[state.error] : undefined;

  return (
    <form ref={formRef} action={action} className="flex flex-col gap-5">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="askedMissing" value={(state.askedMissing ?? []).join(",")} />
      <input type="hidden" name="companySlug" value={slug} />
      {/* В Telegram на iOS cookie во вложенном webview может не дойти — тогда вход по initData. */}
      <input type="hidden" name="initData" ref={initDataRef} />

      <label className="flex flex-col gap-2">
        <span className="text-sm font-bold">{labels.company}</span>
        <input
          name="companyQuery"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPicked(false);
            setSlug("");
          }}
          placeholder={labels.companyPlaceholder}
          autoComplete="off"
          className="h-12 rounded-2xl border border-line bg-surface px-4 text-base outline-none focus:border-accent"
        />
        <span className="text-xs text-ink-faint">{labels.companyHint}</span>
      </label>
      {found.length ? (
        <ul className="-mt-3 flex flex-wrap gap-2">
          {found.map((company) => (
            <li key={company.slug}>
              <button
                type="button"
                onClick={() => {
                  setSlug(company.slug);
                  setQuery(company.name);
                  setPicked(true);
                }}
                className="pr rounded-full bg-surface-soft px-3 py-1.5 text-sm font-semibold"
              >
                {company.name}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {state.candidates?.length ? (
        <ul className="-mt-3 flex flex-wrap gap-2">
          {state.candidates.map((company) => (
            <li key={company.slug}>
              <button
                type="button"
                onClick={() => {
                  setSlug(company.slug);
                  setQuery(company.name);
                  setPicked(true);
                }}
                className="pr rounded-full bg-surface-soft px-3 py-1.5 text-sm font-semibold"
              >
                {company.name}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <label className="flex flex-col gap-2">
        <span className="text-sm font-bold">{labels.text}</span>
        <textarea
          ref={textRef}
          name="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={6}
          maxLength={MAX_TEXT_LENGTH}
          placeholder={labels.textPlaceholder}
          className="rounded-2xl border border-line bg-surface p-4 text-base leading-relaxed outline-none focus:border-accent"
        />
        {/* Показываем предел заранее, иначе клавиатура однажды просто перестаёт отвечать. */}
        {text.length > MAX_TEXT_LENGTH * 0.8 ? (
          <span
            className={`self-end text-xs tabular-nums ${
              text.length > MAX_TEXT_LENGTH * 0.95 ? "font-bold text-warn" : "text-ink-faint"
            }`}
          >
            {text.length} / {MAX_TEXT_LENGTH}
          </span>
        ) : null}
      </label>
      <VoiceInput
        value={text}
        onChange={(next) => {
          setText(next);
          textRef.current?.focus();
        }}
        onCompany={(heard) => {
          // Компанию из голосового подставляем, только если человек не выбрал свою.
          if (picked) return;
          const company = companies.find((c) => c.slug === heard);
          if (!company) return;
          setSlug(company.slug);
          setQuery(company.name);
          setPicked(true);
        }}
        lang={locale === "ru" ? "ru" : undefined}
        labels={labels.voice}
        botUrl={botUrl}
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-2">
          <span className="text-sm font-bold">{labels.when}</span>
          <input
            name="when"
            defaultValue={state.when ?? ""}
            placeholder={labels.whenPlaceholder}
            className="h-12 rounded-2xl border border-line bg-surface px-4 text-base outline-none focus:border-accent"
          />
        </label>
        <label className="flex flex-col gap-2">
          <span className="text-sm font-bold">{labels.ask}</span>
          <input
            name="ask"
            defaultValue={state.ask ?? ""}
            placeholder={labels.askPlaceholder}
            className="h-12 rounded-2xl border border-line bg-surface px-4 text-base outline-none focus:border-accent"
          />
        </label>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-bold">{labels.photo}</span>
        <input
          ref={photoRef}
          type="file"
          name="photo"
          accept={PHOTO_ACCEPT}
          onChange={(e) => setPhotoName(e.target.files?.[0]?.name ?? "")}
          className="sr-only"
        />
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => photoRef.current?.click()}
            className="pr inline-flex h-11 items-center gap-2 rounded-2xl bg-surface-soft px-4 text-sm font-bold"
          >
            📎 {labels.photoPick}
          </button>
          {photoName ? (
            <>
              <span className="min-w-0 flex-1 truncate text-sm text-ink-faint">{photoName}</span>
              <button
                type="button"
                onClick={() => {
                  if (photoRef.current) photoRef.current.value = "";
                  setPhotoName("");
                }}
                className="pr text-sm font-semibold text-ink-faint underline"
              >
                {labels.photoClear}
              </button>
            </>
          ) : null}
        </div>
        <span className="text-xs text-ink-faint">{labels.photoHint}</span>
      </div>

      {need ? (
        <p className="rounded-2xl bg-brand-soft p-4 text-sm font-semibold text-foreground">{need}</p>
      ) : null}
      {blocked ? <p className="text-sm text-danger">{blocked}</p> : null}
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      {state.error === "company" && !state.candidates?.length ? (
        <p className="text-sm text-danger">{labels.companyNotFound}</p>
      ) : null}

      {offer ? (
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            name="offer"
            required
            className="mt-0.5 size-5 shrink-0 accent-[var(--brand)]"
          />
          <span className="leading-snug">
            {offer.label}{" "}
            <a
              href={offer.href}
              target="_blank"
              rel="noopener noreferrer"
              className="pr font-bold text-accent underline"
            >
              {offer.link}
            </a>{" "}
            {offer.after}
          </span>
        </label>
      ) : null}
      {state.error === "offer" && offer ? <p className="text-sm text-danger">{offer.required}</p> : null}

      <p className="text-pretty text-[13px] text-ink-faint">{labels.beforeSubmit}</p>

      {isTma ? null : (
        <button
          type="submit"
          disabled={pending}
          className="pr inline-flex h-[52px] w-full items-center justify-center gap-2 rounded-full bg-primary px-6 text-base font-bold text-primary-ink disabled:opacity-60 sm:w-fit"
        >
          {pending ? labels.sending : labels.submit}
        </button>
      )}
    </form>
  );
}
