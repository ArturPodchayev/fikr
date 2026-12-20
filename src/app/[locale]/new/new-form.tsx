"use client";

import { useActionState, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { VoiceInput, type VoiceInputLabels } from "@/components/site/voice-input";
import { getWebApp } from "@/components/site/tma-bridge";
import { useIsTma, useTmaMainButton } from "@/components/site/tma-main";
import { submitReviewAction } from "./actions";
import { matchCompanies, type CompanyOption } from "./match-companies";
import { MAX_TEXT_LENGTH, type NewComplaintState } from "./fields";
import { PHOTO_ACCEPT } from "./photo";

export type { CompanyOption };

/** Поле формы: 16 px, иначе iOS зумит страницу на фокусе. */
const FIELD =
  "h-12 rounded-[10px] border border-line-strong bg-surface px-4 text-base outline-none focus:border-accent";

export interface NewFormLabels {
  company: string;
  companyPlaceholder: string;
  companyHint: string;
  companyNotFound: string;
  issuer: string;
  issuerPlaceholder: string;
  issuerHint: string;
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

/**
 * Форма нового отзыва: компания, «что случилось?» с голосовым вводом (Kotib AI),
 * «когда» и «чего хотите». Отправка — server action, правила приёма общие с ботом.
 */
export function NewForm({
  locale,
  companies,
  issuers,
  cardSystems,
  preset,
  labels,
  botUrl,
  offer,
}: {
  locale: "uz" | "ru";
  companies: CompanyOption[];
  /** Банки для вопроса «какой банк выпустил карту». */
  issuers: CompanyOption[];
  /** Слаги платёжных систем: при их выборе спрашиваем банк-эмитент. */
  cardSystems: string[];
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

  const pick = (company: CompanyOption) => {
    setSlug(company.slug);
    setQuery(company.name);
    setPicked(true);
  };

  return (
    <form ref={formRef} action={action} className="flex flex-col gap-5">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="askedMissing" value={(state.askedMissing ?? []).join(",")} />
      <input type="hidden" name="companySlug" value={slug} />
      {/* В Telegram на iOS cookie во вложенном webview может не дойти — тогда вход по initData. */}
      <input type="hidden" name="initData" ref={initDataRef} />

      <label className="flex flex-col gap-2">
        <span className="text-sm font-semibold">{labels.company}</span>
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
          className={FIELD}
        />
        <span className="text-[13px] text-ink-faint">{labels.companyHint}</span>
      </label>
      {found.length ? (
        <ul className="-mt-3 flex flex-wrap gap-2">
          {found.map((company) => (
            <li key={company.slug}>
              <button
                type="button"
                onClick={() => pick(company)}
                className="pr h-11 rounded-full border border-line-strong bg-surface px-4 text-sm font-semibold"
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
                onClick={() => pick(company)}
                className="pr h-11 rounded-full border border-line-strong bg-surface px-4 text-sm font-semibold"
              >
                {company.name}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {cardSystems.includes(slug) ? (
        <label className="flex flex-col gap-2">
          <span className="text-sm font-semibold">{labels.issuer}</span>
          <select
            name="issuerSlug"
            required
            defaultValue={state.issuerSlug ?? ""}
            className={`${FIELD} ${state.error === "issuer" ? "border-danger" : ""}`}
          >
            <option value="" disabled>
              {labels.issuerPlaceholder}
            </option>
            {issuers.map((bank) => (
              <option key={bank.slug} value={bank.slug}>
                {bank.name}
              </option>
            ))}
          </select>
          <span className="text-[13px] text-ink-faint">{labels.issuerHint}</span>
        </label>
      ) : null}

      <label className="flex flex-col gap-2">
        <span className="text-sm font-semibold">{labels.text}</span>
        <textarea
          ref={textRef}
          name="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={6}
          maxLength={MAX_TEXT_LENGTH}
          placeholder={labels.textPlaceholder}
          className="rounded-[10px] border border-line-strong bg-surface p-4 text-base leading-relaxed outline-none focus:border-accent"
        />
        {/* Показываем предел заранее, иначе клавиатура однажды просто перестаёт отвечать. */}
        {text.length > MAX_TEXT_LENGTH * 0.8 ? (
          <span
            className={`self-end text-xs tabular-nums ${
              text.length > MAX_TEXT_LENGTH * 0.95 ? "font-semibold text-warn" : "text-ink-faint"
            }`}
          >
            {text.length} / {MAX_TEXT_LENGTH}
          </span>
        ) : null}
      </label>

      {/* Два второстепенных действия рядом: голос и скриншот. */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:gap-3">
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
            pick(company);
          }}
          lang={locale === "ru" ? "ru" : undefined}
          labels={labels.voice}
          botUrl={botUrl}
        />
        <div className="flex min-w-0 flex-col gap-1.5">
          <input
            ref={photoRef}
            type="file"
            name="photo"
            accept={PHOTO_ACCEPT}
            onChange={(e) => setPhotoName(e.target.files?.[0]?.name ?? "")}
            className="sr-only"
          />
          <button
            type="button"
            onClick={() => photoRef.current?.click()}
            className="pr inline-flex h-11 items-center gap-2 self-start rounded-[10px] border border-line-strong bg-surface px-4 text-sm font-semibold"
          >
            <svg
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
              className="size-4 flex-none"
            >
              <rect x="2" y="3.25" width="12" height="9.5" rx="1.75" />
              <circle cx="6" cy="6.6" r="1.1" />
              <path d="m2.75 11.5 3-2.8 2.4 2.1 2.3-2.1 2.8 2.5" />
            </svg>
            {labels.photoPick}
          </button>
          {photoName ? (
            <span className="flex min-w-0 items-center gap-2 text-[13px]">
              <span className="min-w-0 truncate text-ink-faint">{photoName}</span>
              <button
                type="button"
                onClick={() => {
                  if (photoRef.current) photoRef.current.value = "";
                  setPhotoName("");
                }}
                className="pr flex-none font-semibold text-ink-faint underline"
              >
                {labels.photoClear}
              </button>
            </span>
          ) : null}
        </div>
      </div>
      <p className="-mt-2 text-[13px] text-ink-faint">{labels.photoHint}</p>

      <label className="flex flex-col gap-2">
        <span className="text-sm font-semibold">{labels.when}</span>
        <input name="when" defaultValue={state.when ?? ""} placeholder={labels.whenPlaceholder} className={FIELD} />
      </label>
      <label className="flex flex-col gap-2">
        <span className="text-sm font-semibold">{labels.ask}</span>
        <input name="ask" defaultValue={state.ask ?? ""} placeholder={labels.askPlaceholder} className={FIELD} />
      </label>

      {need ? (
        <p className="rounded-[10px] border border-line bg-surface-soft p-4 text-sm font-semibold text-foreground">
          {need}
        </p>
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
              className="pr font-semibold text-accent underline"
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
          className="pr inline-flex h-11 w-full items-center justify-center rounded-[10px] bg-primary px-6 text-base font-semibold text-primary-ink disabled:opacity-60"
        >
          {pending ? labels.sending : labels.submit}
        </button>
      )}
    </form>
  );
}
