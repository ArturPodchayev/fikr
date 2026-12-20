"use client";

import { useActionState, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { VoiceInput, type VoiceInputLabels } from "@/components/site/voice-input";
import { getWebApp, TMA_FROM_NEW, withWebApp } from "@/components/site/tma-bridge";
import { haptic, useIsTma, useTmaBackButton, useTmaMainButton } from "@/components/site/tma-main";
import { compressImage, formatBytes, type CompressedImage } from "@/lib/image-compress";
import { submitReviewAction } from "./actions";
import { matchCompanies, type CompanyOption } from "./match-companies";
import { MAX_TEXT_LENGTH, MIN_TEXT_LENGTH, type NewComplaintState } from "./fields";

export type { CompanyOption };

/** Поле формы: 16 px, иначе iOS зумит страницу на фокусе. */
const FIELD =
  "h-12 w-full rounded-[12px] border border-line-strong bg-surface px-4 text-base outline-none transition-colors focus:border-accent";

/** Чаще всего пишут про них — показываем, пока поле поиска пустое. */
const POPULAR = [
  "tbc-bank",
  "uzum-bank",
  "kapitalbank",
  "payme",
  "click",
  "humo",
  "uzcard",
  "alif",
  "hamkorbank",
  "ipak-yoli",
];

export interface NewFormStepLabels {
  of: string;
  companyTitle: string;
  companyLead: string;
  textTitle: string;
  textLead: string;
  detailsTitle: string;
  detailsLead: string;
  next: string;
  back: string;
  popular: string;
  change: string;
  needCompany: string;
  notInList: string;
  photoAdd: string;
  photoAddHint: string;
  photoPreparing: string;
  photoUnreadable: string;
  photoLater: string;
  photoLaterHint: string;
  photoReady: string;
  sendingTitle: string;
  sendingHint: string;
  stageText: string;
  stageCompany: string;
  stagePhoto: string;
  stagePrivacy: string;
  stagePublish: string;
}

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
  steps: NewFormStepLabels;
}

type Step = 0 | 1 | 2;
const STEPS = 3;

/** На какой шаг вернуть человека, когда сервер ответил вопросом или ошибкой. */
function stepFor(state: NewComplaintState): Step | null {
  if (state.error === "company" || state.error === "issuer" || state.need === "company") return 0;
  if (state.error === "short" || state.error === "long" || state.need || state.blocked) return 1;
  if (state.error) return 2;
  return null;
}

const STROKE = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

/**
 * Форма нового отзыва по шагам: компания → что случилось (текст или голос, Kotib AI)
 * → детали (скриншот, когда, чего ждёте) → опубликовать. Все поля живут в одной
 * форме, шаги только прячут лишнее. Отправка — тот же server action, правила
 * приёма общие с ботом. В Mini App ведут MainButton и BackButton Telegram.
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
  const [state, dispatch, pending] = useActionState<NewComplaintState, FormData>(submitReviewAction, {});
  const s = labels.steps;
  const [text, setText] = useState(state.text ?? "");
  const [query, setQuery] = useState(state.companyQuery ?? preset?.name ?? "");
  const [slug, setSlug] = useState(state.companySlug ?? preset?.slug ?? "");
  const [picked, setPicked] = useState(Boolean(state.companySlug ?? preset));
  const [issuer, setIssuer] = useState(state.issuerSlug ?? "");
  const [offerOk, setOfferOk] = useState(false);
  const [step, setStep] = useState<Step>(preset && !cardSystems.includes(preset.slug) ? 1 : 0);
  /** Подсказка шага, когда «Дальше» нажали раньше времени. */
  const [hint, setHint] = useState<string | null>(null);
  const [photo, setPhoto] = useState<CompressedImage | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoBad, setPhotoBad] = useState(false);

  const photoRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const initDataRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  /** Второе нажатие до того, как React показал загрузку, не отправляет отзыв дважды. */
  const submitting = useRef(false);

  // Сервер вернул вопрос арбитра или ошибку — ведём на шаг, где это исправляется.
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    const target = stepFor(state);
    if (target !== null) setStep(target);
    setHint(null);
  }

  useEffect(() => {
    if (!(state.error || state.need || state.blocked)) return;
    haptic("error");
    // Отзыв не ушёл — страница отзыва потом откроется не из формы.
    try {
      sessionStorage.removeItem(TMA_FROM_NEW);
    } catch {
      // Приватный режим.
    }
  }, [state]);

  useEffect(() => {
    if (!pending) submitting.current = false;
  }, [pending]);

  // Скрипт Telegram подгружается асинхронно: значение проставляем после рендера,
  // чтобы не было расхождения с разметкой сервера.
  useEffect(() => {
    if (initDataRef.current) initDataRef.current.value = getWebApp()?.initData ?? "";
  });

  // Превью живёт, пока выбрано это фото.
  useEffect(() => {
    if (!photo) return;
    return () => URL.revokeObjectURL(photo.previewUrl);
  }, [photo]);

  const found = useMemo(() => (picked ? [] : matchCompanies(query, companies)), [picked, query, companies]);
  const popular = useMemo(
    () => POPULAR.map((p) => companies.find((c) => c.slug === p)).filter((c) => c !== undefined),
    [companies],
  );
  const pickedName = companies.find((c) => c.slug === slug)?.name ?? query;
  const needsIssuer = cardSystems.includes(slug);
  const need = state.need ? labels.needs[state.need] : undefined;
  const blocked = state.blocked ? labels.blocked[state.blocked] : undefined;
  const error = state.error && state.error !== "offer" ? labels.errors[state.error] : undefined;

  const goTo = useCallback((next: Step) => {
    setHint(null);
    setStep(next);
    topRef.current?.scrollIntoView({ block: "start" });
  }, []);

  const pick = (company: CompanyOption) => {
    setSlug(company.slug);
    setQuery(company.name);
    setPicked(true);
    setHint(null);
    haptic("light");
    // Компания без вопроса про банк — сразу к рассказу.
    if (step === 0 && !cardSystems.includes(company.slug)) goTo(1);
  };

  const warn = (message: string) => {
    setHint(message);
    haptic("error");
  };

  const submit = useCallback(() => {
    if (pending || submitting.current || photoBusy) return;
    submitting.current = true;
    formRef.current?.requestSubmit();
  }, [pending, photoBusy]);

  const advance = useCallback(() => {
    if (step === 0) {
      if (!slug && query.trim().length < 2) return warn(s.needCompany);
      if (needsIssuer && !issuer) return warn(labels.errors.issuer);
      goTo(1);
      if (!text) textRef.current?.focus();
      return;
    }
    if (step === 1) {
      if (text.trim().length < MIN_TEXT_LENGTH) return warn(labels.errors.short);
      textRef.current?.blur();
      return goTo(2);
    }
    if (offer && !offerOk) return warn(offer.required);
    submit();
  }, [step, slug, query, needsIssuer, issuer, text, offer, offerOk, submit, goTo, s, labels.errors]);

  const back = useCallback(() => goTo(Math.max(0, step - 1) as Step), [goTo, step]);

  // MainButton получает стабильную функцию: иначе он перерегистрируется на каждую букву.
  const advanceRef = useRef(advance);
  useEffect(() => {
    advanceRef.current = advance;
  }, [advance]);
  const advanceStable = useCallback(() => advanceRef.current(), []);

  const isTma = useIsTma();
  useTmaMainButton(
    isTma
      ? {
          label: step < 2 ? s.next : labels.submit,
          onClick: advanceStable,
          loading: pending,
          enabled: !photoBusy,
        }
      : null,
  );
  useTmaBackButton(isTma && step > 0 && !pending ? back : null);

  // Mini App на iPhone: системная галерея во вложенном WebView Telegram закрывается
  // сама, поэтому там скриншот присылают в чат бота после публикации.
  const [iosTma, setIosTma] = useState(false);
  const [photoLater, setPhotoLater] = useState(false);
  useEffect(() => {
    if (!isTma) return;
    let alive = true;
    withWebApp((tg) => {
      if (alive && tg.platform === "ios") setIosTma(true);
    });
    return () => {
      alive = false;
    };
  }, [isTma]);

  // Каждая попытка выбора — новый <input type=file>: в WebView на iPhone поле,
  // чей системный лист закрылся без выбора, больше не открывается.
  const [pickerKey, setPickerKey] = useState(0);
  const pickStarted = useRef(0);
  const pickChanged = useRef(0);
  useEffect(() => {
    const onReturn = () => {
      if (document.hidden || !pickStarted.current) return;
      const started = pickStarted.current;
      // change приходит сразу после закрытия листа; ждём его, потом решаем.
      window.setTimeout(() => {
        if (pickStarted.current !== started || pickChanged.current >= started) return;
        pickStarted.current = 0;
        setPickerKey((k) => k + 1);
      }, 1500);
    };
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, []);

  const onPhoto = async (file: File | undefined) => {
    pickChanged.current = Date.now();
    pickStarted.current = 0;
    if (!file) return setPickerKey((k) => k + 1);
    setPhotoBad(false);
    setPhotoBusy(true);
    let ready: CompressedImage | null = null;
    try {
      ready = await compressImage(file);
    } catch {
      ready = null;
    }
    setPhotoBusy(false);
    setPickerKey((k) => k + 1);
    if (!ready) {
      setPhotoBad(true);
      haptic("error");
      return;
    }
    setPhoto(ready);
    haptic("success");
  };

  // Файл кладём в FormData сами: сжатый на телефоне, а не исходный из галереи.
  const formAction = (form: FormData) => {
    form.delete("photo");
    if (photo) form.set("photo", photo.file);
    haptic("medium");
    try {
      sessionStorage.setItem(TMA_FROM_NEW, "1");
    } catch {
      // Без флага «назад» просто вернёт в форму.
    }
    dispatch(form);
  };

  const titles = [
    { title: s.companyTitle, lead: s.companyLead },
    { title: s.textTitle, lead: s.textLead },
    { title: s.detailsTitle, lead: s.detailsLead },
  ];
  const stages = [s.stageText, s.stageCompany, ...(photo ? [s.stagePhoto] : []), s.stagePrivacy, s.stagePublish];

  return (
    <form ref={formRef} action={formAction} noValidate className="flex flex-col gap-5">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="askedMissing" value={(state.askedMissing ?? []).join(",")} />
      <input type="hidden" name="companySlug" value={slug} />
      <input type="hidden" name="companyQuery" value={query} />
      {/* В Telegram на iOS cookie во вложенном webview может не дойти — тогда вход по initData. */}
      <input type="hidden" name="initData" ref={initDataRef} />

      {/* Шапка шага: полоска прогресса, заголовок и одна строка пояснения. */}
      <div ref={topRef} className="flex scroll-mt-4 flex-col gap-3">
        <div className="flex items-center gap-3">
          <div className="grid flex-1 grid-cols-3 gap-1.5" aria-hidden>
            {Array.from({ length: STEPS }, (_, i) => (
              <span key={i} className="h-1 overflow-hidden rounded-full bg-line">
                <span
                  className={`block h-full origin-left rounded-full bg-accent transition-transform duration-300 ${
                    i <= step ? "scale-x-100" : "scale-x-0"
                  }`}
                />
              </span>
            ))}
          </div>
          <span className="text-xs font-semibold tabular-nums text-ink-faint">
            {s.of.replace("{n}", String(step + 1)).replace("{total}", String(STEPS))}
          </span>
        </div>
        <div key={step} className="tma-fade flex flex-col gap-1">
          <h2 className="text-[22px] font-extrabold leading-tight tracking-[-0.03em]">{titles[step].title}</h2>
          <p className="text-pretty text-sm text-ink-soft">{titles[step].lead}</p>
        </div>
      </div>

      {/* Шаг 1: компания. */}
      <section hidden={step !== 0} className="flex flex-col gap-4">
        {picked && slug ? (
          <div className="flex items-center gap-3 rounded-[14px] border border-accent/40 bg-surface p-3.5">
            <span
              aria-hidden
              className="grid size-10 flex-none place-items-center rounded-full bg-avatar text-base font-semibold"
            >
              {pickedName.charAt(0).toUpperCase()}
            </span>
            <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{pickedName}</span>
            <button
              type="button"
              onClick={() => {
                setPicked(false);
                setSlug("");
                setQuery("");
                setIssuer("");
                requestAnimationFrame(() => searchRef.current?.focus());
              }}
              className="pr h-9 flex-none rounded-[10px] px-3 text-sm font-semibold text-accent"
            >
              {s.change}
            </button>
          </div>
        ) : (
          <>
            <div className="relative">
              <svg viewBox="0 0 24 24" aria-hidden className="absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-ink-faint" {...STROKE}>
                <circle cx="11" cy="11" r="6.5" />
                <path d="m16 16 4.5 4.5" />
              </svg>
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPicked(false);
                  setSlug("");
                  setHint(null);
                }}
                placeholder={labels.companyPlaceholder}
                aria-label={labels.company}
                autoComplete="off"
                enterKeyHint="next"
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  if (found[0]) pick(found[0]);
                  else advance();
                }}
                className={`${FIELD} pl-11`}
              />
            </div>
            {found.length ? (
              <ul className="-mt-1 flex flex-col divide-y divide-line overflow-hidden rounded-[14px] border border-line bg-surface">
                {found.map((company) => (
                  <li key={company.slug}>
                    <button
                      type="button"
                      onClick={() => pick(company)}
                      className="flex min-h-12 w-full items-center gap-3 px-4 text-left active:bg-surface-soft"
                    >
                      <span
                        aria-hidden
                        className="grid size-8 flex-none place-items-center rounded-full bg-avatar text-sm font-semibold"
                      >
                        {company.name.charAt(0).toUpperCase()}
                      </span>
                      <span className="flex-1 text-[15px] font-medium">{company.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : query.trim().length >= 2 ? (
              <p className="-mt-1 text-[13px] text-ink-faint">{s.notInList}</p>
            ) : (
              <div className="flex flex-col gap-2.5">
                <span className="text-[13px] font-medium text-ink-faint">{s.popular}</span>
                <ul className="flex flex-wrap gap-2">
                  {popular.map((company) => (
                    <li key={company.slug}>
                      <button
                        type="button"
                        onClick={() => pick(company)}
                        className="pr h-10 rounded-full border border-line-strong bg-surface px-4 text-sm font-semibold"
                      >
                        {company.name}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
        {state.candidates?.length && !picked ? (
          <ul className="flex flex-wrap gap-2">
            {state.candidates.map((company) => (
              <li key={company.slug}>
                <button
                  type="button"
                  onClick={() => pick(company)}
                  className="pr h-10 rounded-full border border-accent/50 bg-surface px-4 text-sm font-semibold"
                >
                  {company.name}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {needsIssuer ? (
          <label className="flex flex-col gap-2">
            <span className="text-sm font-semibold">{labels.issuer}</span>
            <select
              name="issuerSlug"
              value={issuer}
              onChange={(e) => {
                setIssuer(e.target.value);
                setHint(null);
              }}
              className={`${FIELD} ${state.error === "issuer" && !issuer ? "border-danger" : ""}`}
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
        {step === 0 && state.error === "company" && !state.candidates?.length ? (
          <p className="text-sm text-danger">{labels.companyNotFound}</p>
        ) : null}
      </section>

      {/* Шаг 2: что случилось. Вопрос арбитра — прямо над полем. */}
      <section hidden={step !== 1} className="flex flex-col gap-3">
        {picked && slug ? (
          <button
            type="button"
            onClick={() => goTo(0)}
            className="pr inline-flex h-8 items-center gap-1.5 self-start rounded-full bg-surface-soft px-3 text-[13px] font-semibold text-ink-soft"
          >
            {pickedName}
            <svg viewBox="0 0 16 16" aria-hidden className="size-3.5" {...STROKE}>
              <path d="m4.5 6.5 3.5 3.5 3.5-3.5" />
            </svg>
          </button>
        ) : null}
        {need ? (
          <p className="rounded-[12px] border border-accent/30 bg-brand-soft p-3.5 text-sm font-semibold text-foreground">
            {need}
          </p>
        ) : null}
        <textarea
          ref={textRef}
          name="text"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setHint(null);
          }}
          rows={7}
          maxLength={MAX_TEXT_LENGTH}
          placeholder={labels.textPlaceholder}
          aria-label={labels.text}
          className="min-h-44 w-full rounded-[14px] border border-line-strong bg-surface p-4 text-base leading-relaxed outline-none transition-colors focus:border-accent"
        />
        <div className="flex items-start justify-between gap-3">
          <VoiceInput
            value={text}
            onChange={(next) => {
              setText(next);
              setHint(null);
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
          {/* Предел видно заранее, иначе клавиатура однажды просто перестаёт отвечать. */}
          <span
            className={`pt-3 text-xs tabular-nums ${
              text.length > MAX_TEXT_LENGTH * 0.95
                ? "font-semibold text-warn"
                : text.trim().length < MIN_TEXT_LENGTH
                  ? "text-ink-faint"
                  : "text-ok"
            }`}
          >
            {text.length > MAX_TEXT_LENGTH * 0.8 ? `${text.length} / ${MAX_TEXT_LENGTH}` : text.trim().length >= MIN_TEXT_LENGTH ? "✓" : ""}
          </span>
        </div>
      </section>

      {/* Шаг 3: детали и отправка. */}
      <section hidden={step !== 2} className="flex flex-col gap-4">
        {iosTma ? (
          <label className="flex min-h-[76px] cursor-pointer items-center gap-3.5 rounded-[14px] border border-line bg-surface px-4 py-3">
            <input type="hidden" name="photoLater" value={photoLater ? "1" : ""} />
            <span aria-hidden className="grid size-11 flex-none place-items-center rounded-full bg-brand-soft text-accent">
              <svg viewBox="0 0 24 24" className="size-5" {...STROKE}>
                <rect x="3.5" y="5" width="17" height="14" rx="2.5" />
                <circle cx="9" cy="10" r="1.6" />
                <path d="m4.5 17 4.3-4 3.4 3 3.2-3 4 3.6" />
              </svg>
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-[15px] font-semibold">{s.photoLater}</span>
              <span className="text-pretty text-[13px] text-ink-faint">{s.photoLaterHint}</span>
            </span>
            <input
              type="checkbox"
              checked={photoLater}
              onChange={(e) => setPhotoLater(e.target.checked)}
              className="size-5 flex-none accent-[var(--brand)]"
            />
          </label>
        ) : photo ? (
          <div className="flex items-center gap-3 rounded-[14px] border border-line bg-surface p-2.5">
            {/* Превью — локальный object URL, оптимизатору картинок тут делать нечего. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.previewUrl} alt="" className="size-16 flex-none rounded-[10px] bg-surface-soft object-cover" />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate text-sm font-semibold">{labels.photo.replace(/\s*\(.*\)$/, "")}</span>
              <span className="text-[13px] text-ok">
                {s.photoReady.replace("{size}", formatBytes(photo.file.size, locale))}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPhoto(null)}
              aria-label={labels.photoClear}
              className="pr grid size-10 flex-none place-items-center rounded-full text-ink-faint active:bg-surface-soft"
            >
              <svg viewBox="0 0 16 16" aria-hidden className="size-4" {...STROKE}>
                <path d="m4 4 8 8M12 4l-8 8" />
              </svg>
            </button>
          </div>
        ) : (
          /*
           * Системный выбор фото открывает настоящее касание по самому <input type=file>:
           * он прозрачный и лежит поверх плитки. Программный input.click() в WebView
           * Telegram на iPhone открывает лист и тут же его закрывает.
           */
          <label
            data-file-pick
            className="relative flex min-h-[76px] items-center gap-3.5 overflow-hidden rounded-[14px] border border-dashed border-line-strong bg-surface px-4 text-left"
          >
            <input
              key={pickerKey}
              ref={photoRef}
              type="file"
              accept="image/*"
              disabled={photoBusy}
              aria-label={s.photoAdd}
              onClick={() => {
                pickStarted.current = Date.now();
              }}
              onChange={(e) => void onPhoto(e.target.files?.[0])}
              className="absolute inset-0 z-10 cursor-pointer opacity-0"
            />
            <span aria-hidden className="grid size-11 flex-none place-items-center rounded-full bg-brand-soft text-accent">
              {photoBusy ? (
                <span className="size-4 animate-spin rounded-full border-2 border-accent/30 border-t-accent" />
              ) : (
                <svg viewBox="0 0 24 24" className="size-5" {...STROKE}>
                  <rect x="3.5" y="5" width="17" height="14" rx="2.5" />
                  <circle cx="9" cy="10" r="1.6" />
                  <path d="m4.5 17 4.3-4 3.4 3 3.2-3 4 3.6" />
                </svg>
              )}
            </span>
            <span aria-hidden className="flex min-w-0 flex-col">
              <span className="text-[15px] font-semibold">{photoBusy ? s.photoPreparing : s.photoAdd}</span>
              <span className="text-[13px] text-ink-faint">{s.photoAddHint}</span>
            </span>
          </label>
        )}
        {photoBad ? <p className="-mt-2 text-sm text-danger">{s.photoUnreadable}</p> : null}
        <p className="-mt-2 text-pretty text-[13px] text-ink-faint">{labels.photoHint}</p>

        <label className="flex flex-col gap-2">
          <span className="text-sm font-semibold">{labels.when}</span>
          <input name="when" defaultValue={state.when ?? ""} placeholder={labels.whenPlaceholder} enterKeyHint="next" className={FIELD} />
        </label>
        <label className="flex flex-col gap-2">
          <span className="text-sm font-semibold">{labels.ask}</span>
          <input name="ask" defaultValue={state.ask ?? ""} placeholder={labels.askPlaceholder} enterKeyHint="done" className={FIELD} />
        </label>

        {offer ? (
          <label className="flex items-start gap-3 rounded-[14px] bg-surface-soft p-3.5 text-sm">
            <input
              type="checkbox"
              name="offer"
              checked={offerOk}
              onChange={(e) => {
                setOfferOk(e.target.checked);
                setHint(null);
              }}
              className="mt-0.5 size-5 shrink-0 accent-[var(--brand)]"
            />
            <span className="leading-snug">
              {offer.label}{" "}
              <a href={offer.href} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent underline">
                {offer.link}
              </a>{" "}
              {offer.after}
            </span>
          </label>
        ) : null}
        {state.error === "offer" && offer && !offerOk ? <p className="text-sm text-danger">{offer.required}</p> : null}
        <p className="text-pretty text-[13px] text-ink-faint">{labels.beforeSubmit}</p>
      </section>

      {/* Ответ сервера и подсказки шага — над кнопками, чтобы их было видно. */}
      {hint ? (
        <p role="alert" className="tma-fade rounded-[12px] bg-danger-soft px-3.5 py-3 text-sm font-medium text-danger">
          {hint}
        </p>
      ) : null}
      {!hint && blocked ? <p role="alert" className="text-sm text-danger">{blocked}</p> : null}
      {!hint && error && state.error !== "company" ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}

      {/* Вне Telegram — свои кнопки; в Mini App их заменяют MainButton и BackButton. */}
      <div className="tma-fallback flex gap-2">
        {step > 0 ? (
          <button
            type="button"
            onClick={back}
            disabled={pending}
            className="pr h-12 rounded-[12px] border border-line-strong bg-surface px-5 text-[15px] font-semibold"
          >
            {s.back}
          </button>
        ) : null}
        <button
          type="button"
          onClick={advance}
          disabled={pending || photoBusy}
          className="pr inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-[12px] bg-primary px-6 text-[15px] font-semibold text-primary-ink disabled:opacity-60"
        >
          {pending ? (
            <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-primary-ink/30 border-t-primary-ink" />
          ) : null}
          {pending ? labels.sending : step < 2 ? s.next : labels.submit}
        </button>
      </div>

      {pending ? <SendingSheet title={s.sendingTitle} hint={s.sendingHint} stages={stages} /> : null}
    </form>
  );
}

/**
 * Пока сервер разбирает отзыв (арбитр, скриншот, маска ПДн), человек видит,
 * что идёт работа: шаги отмечаются по очереди, последний ждёт ответа.
 */
function SendingSheet({ title, hint, stages }: { title: string; hint: string; stages: string[] }) {
  const [done, setDone] = useState(0);
  useEffect(() => {
    if (done >= stages.length - 1) return;
    const timer = window.setTimeout(() => setDone((d) => d + 1), 1300);
    return () => window.clearTimeout(timer);
  }, [done, stages.length]);

  return (
    <div
      role="status"
      aria-live="polite"
      className="tma-sheet fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-background/95 px-8 backdrop-blur-sm"
    >
      <span aria-hidden className="relative grid size-16 place-items-center text-accent">
        <span className="rip" />
        <span className="rip rip-2" />
        <span className="size-3 rounded-full bg-accent" />
      </span>
      <div className="flex flex-col items-center gap-1.5 text-center">
        <p className="text-xl font-extrabold tracking-[-0.02em]">{title}</p>
        <p className="text-sm text-ink-faint">{hint}</p>
      </div>
      <ol className="flex w-full max-w-[280px] flex-col gap-2.5">
        {stages.map((stage, i) => (
          <li
            key={stage}
            className={`flex items-center gap-3 text-[15px] transition-colors duration-300 ${
              i < done ? "text-foreground" : i === done ? "font-semibold text-foreground" : "text-ink-faint"
            }`}
          >
            <span
              aria-hidden
              className={`grid size-5 flex-none place-items-center rounded-full transition-colors duration-300 ${
                i < done ? "bg-ok text-surface" : i === done ? "border-2 border-accent" : "border-2 border-line-strong"
              }`}
            >
              {i < done ? (
                <svg viewBox="0 0 16 16" className="size-3" {...STROKE} strokeWidth={2.2}>
                  <path d="m3.5 8.4 3.1 3.1L12.5 5" />
                </svg>
              ) : i === done ? (
                <span className="size-1.5 animate-pulse rounded-full bg-accent" />
              ) : null}
            </span>
            {stage}
          </li>
        ))}
      </ol>
    </div>
  );
}
