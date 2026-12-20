"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { motion, useReducedMotion } from "motion/react";
import { useTranslations } from "next-intl";
import { NextStep, NextStepProvider, useNextStep, type CardComponentProps, type Step } from "nextstepjs";
import { useNextAdapter } from "nextstepjs/adapters/next";
import { finishTourAction } from "@/app/[locale]/cabinet/tour-actions";

/**
 * Тур по кабинету при первом входе. Курсор едет от прошлой цели к текущей и
 * щёлкает по ней: за пять шагов человек видит не описание кнопок, а порядок
 * работы — посмотреть, ответить, сравниться с рынком, позвать коллег, написать нам.
 * При prefers-reduced-motion курсора нет, остаются карточка и кнопки.
 */

export const TOUR = "cabinet";

/** Пройденный тур на этом устройстве: мост до серверного флага. */
export const DONE_KEY = "fikr_cabinet_tour_done";
const DONE_TTL_MS = 60 * 60 * 1000;

/** Как часто и как долго ждём, пока цель шага окажется на экране. */
const TARGET_POLL_MS = 60;
const TARGET_WAIT_MS = 2000;
const TARGET_NEAR_PX = 48;

/** Шаг держится на экране столько, чтобы прочитать две строки. */
const STEP_MS = 4200;
/** Переезд курсора: пружина примерно на 600 мс. */
const CURSOR_SPRING = { type: "spring", stiffness: 120, damping: 18, mass: 0.9 } as const;

export type TourStepKey = "overview" | "queue" | "market" | "team" | "feedback";

export interface TourStepSource {
  key: TourStepKey;
  selector: string;
  /** Цель на узком экране, если на широком и узком это разные элементы. */
  selectorNarrow?: string;
  nextRoute?: string;
  prevRoute?: string;
  side?: Step["side"];
}

/** Телефон или широкий экран: от этого зависит, на что показывать. */
function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1023px)");
    const sync = () => setNarrow(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return narrow;
}

/**
 * Ждём, пока цель шага окажется на экране и её размеры перестанут меняться.
 * После перехода на другую страницу элемент сначала не смонтирован, а потом
 * недолго живёт скрытым — его прямоугольник нулевой, и подсветка без этой
 * паузы прыгает в левый верхний угол. Пока ждём, тур не показываем, а как
 * только цель измерилась — просим NextStep пересчитать позицию.
 */
function useTargetReady(selector: string | undefined, step: number): boolean {
  const key = `${step}|${selector ?? ""}`;
  const [readyKey, setReadyKey] = useState<string | null>(null);

  useEffect(() => {
    if (!selector) {
      const once = requestAnimationFrame(() => setReadyKey(key));
      return () => cancelAnimationFrame(once);
    }
    // Ставим метку сразу, в теле эффекта: между сменой шага и первым кадром
    // проверки подсветка не должна мелькнуть на старом месте.
    document.body.dataset.tourWaiting = "";
    let shown = false;
    let waited = 0;
    const show = () => {
      shown = true;
      delete document.body.dataset.tourWaiting;
      setReadyKey(key);
    };
    const hide = () => {
      shown = false;
      // Пока ждём — тур не показываем: ни карточки, ни подсветки.
      document.body.dataset.tourWaiting = "";
      setReadyKey(null);
    };
    const check = () => {
      const box = document.querySelector(selector)?.getBoundingClientRect();
      const measured = !!box && box.width > 0 && box.height > 0;
      if (shown) {
        // Цель исчезла — значит начался переход на другую страницу. Либо
        // страница ещё прокручивается, и подсветка пока вне экрана.
        const spot = document.querySelector('[data-name="nextstep-pointer"]')?.getBoundingClientRect();
        const offscreen = !!spot && (spot.bottom < 0 || spot.top > window.innerHeight);
        if (!measured || offscreen) {
          waited = 0;
          hide();
        }
        return;
      }
      hide();
      waited += TARGET_POLL_MS;
      if (!measured) {
        // Не ждём дольше двух секунд: лучше показать как есть, чем ничего.
        if (waited > TARGET_WAIT_MS) show();
        return;
      }
      // Цель на месте — просим NextStep пересчитать подсветку и ждём, пока
      // она доедет: иначе видно, как окно летит через весь экран из угла.
      window.dispatchEvent(new Event("resize"));
      const hole = document.querySelector('[data-name="nextstep-pointer"]')?.getBoundingClientRect();
      const near =
        !hole ||
        (Math.abs(hole.x - box.x) < TARGET_NEAR_PX &&
          Math.abs(hole.y - box.y) < TARGET_NEAR_PX &&
          // И цель уже доехала прокруткой до экрана, а не осталась выше него.
          hole.y > -TARGET_NEAR_PX &&
          hole.y < window.innerHeight - TARGET_NEAR_PX);
      if (near || waited > TARGET_WAIT_MS) show();
    };
    const first = requestAnimationFrame(check);
    const id = window.setInterval(check, TARGET_POLL_MS);
    return () => {
      cancelAnimationFrame(first);
      window.clearInterval(id);
      delete document.body.dataset.tourWaiting;
    };
  }, [selector, step, key]);

  return readyKey === key;
}

function centerOf(selector: string): { x: number; y: number } | null {
  const node = document.querySelector(selector);
  if (!node) return null;
  const box = node.getBoundingClientRect();
  if (!box.width && !box.height) return null;
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

/**
 * Где курсор остановился на прошлом шаге. Живёт вне компонента: между шагами
 * карточка пересоздаётся, а поездка должна продолжаться с того же места.
 */
let lastPoint: { x: number; y: number } | null = null;

/** Курсор и щелчок: живут поверх всего, вне карточки. */
function Cursor({ step, selector }: { step: number; selector: string }) {
  const [trip, setTrip] = useState<{
    from: { x: number; y: number };
    to: { x: number; y: number };
  } | null>(null);

  useEffect(() => {
    let tries = 0;
    let alive = true;
    let previous: { x: number; y: number } | null = null;
    // Цель появляется после перехода на другую страницу, а потом подсветка
    // доводит её прокруткой: ждём, пока координаты перестанут меняться.
    const find = () => {
      if (!alive) return;
      const point = centerOf(selector);
      if (point && previous && Math.abs(point.x - previous.x) < 2 && Math.abs(point.y - previous.y) < 2) {
        setTrip({ from: lastPoint ?? { x: point.x, y: point.y - 180 }, to: point });
        lastPoint = point;
        return;
      }
      previous = point;
      if (tries++ < 20) window.setTimeout(find, 130);
    };
    find();
    return () => {
      alive = false;
    };
  }, [selector, step]);

  if (!trip) return null;

  // Через портал: карточка шага лежит в контейнере с transform, а внутри него
  // position: fixed считается от контейнера, а не от окна.
  return createPortal(
    <motion.div
      key={step}
      aria-hidden
      initial={{ x: trip.from.x, y: trip.from.y }}
      animate={{ x: trip.to.x, y: trip.to.y }}
      transition={CURSOR_SPRING}
      className="pointer-events-none fixed left-0 top-0 z-[1000]"
    >
      <motion.span
        className="absolute -left-5 -top-5 block size-10 rounded-full bg-surface-soft"
        initial={{ scale: 0, opacity: 0 }}
        animate={{ scale: [0, 1.15, 1.6], opacity: [0, 0.85, 0] }}
        transition={{ duration: 0.7, delay: 0.55, ease: "easeOut" }}
      />
      <svg viewBox="0 0 24 24" className="size-7 drop-shadow-[0_2px_6px_rgba(0,0,0,0.35)]">
        <path
          d="M5 2.5 18.5 11.2l-5.6 1.1 3 6-2.6 1.2-3-6L6 17.6 5 2.5Z"
          fill="#ffffff"
          stroke="var(--brand)"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      </svg>
    </motion.div>,
    document.body,
  );
}

function TourCard({
  step,
  currentStep,
  totalSteps,
  nextStep,
  prevStep,
  skipTour,
  arrow,
}: CardComponentProps) {
  const t = useTranslations("cabinet.tour");
  const reduced = useReducedMotion();
  const [paused, setPaused] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const titleId = `tour-step-${currentStep}`;
  const ready = useTargetReady(step.selector, currentStep);
  const last = currentStep === totalSteps - 1;

  // Новый шаг — фокус на карточку: с клавиатуры следующий Tab попадает на
  // «Далее», а экранный диктор читает подсказку целиком.
  useEffect(() => {
    card.current?.focus({ preventScroll: true });
  }, [currentStep]);

  // Автопереход: пока курсор на карточке — ждём, человек читает.
  useEffect(() => {
    if (paused || !ready) return;
    const id = window.setTimeout(() => (last ? skipTour?.() : nextStep()), STEP_MS);
    return () => window.clearTimeout(id);
  }, [currentStep, paused, ready, last, nextStep, skipTour]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") skipTour?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [skipTour]);

  return (
    <div
      ref={card}
      tabIndex={-1}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      role="dialog"
      aria-live="polite"
      aria-labelledby={titleId}
      className={`cab w-[19rem] rounded-[12px] border border-line bg-surface p-4 text-foreground shadow-raised outline-none ${
        ready ? "" : "pointer-events-none invisible"
      }`}
    >
      {!reduced && ready && step.selector ? (
        <Cursor step={currentStep} selector={step.selector} />
      ) : null}
      <p className="text-xs font-bold text-ink-soft tabular-nums">
        {t("of", { n: currentStep + 1, total: totalSteps })}
      </p>
      <h2 id={titleId} className="mt-1 text-base font-semibold leading-snug tracking-[-0.02em]">
        {step.title}
      </h2>
      <div className="mt-1 text-sm leading-snug text-ink-soft">{step.content}</div>
      <div
        className="mt-3 flex items-center gap-1"
        onFocusCapture={() => setPaused(true)}
        onBlurCapture={() => setPaused(false)}
      >
        {currentStep > 0 ? (
          <button
            type="button"
            onClick={prevStep}
            className="pr h-11 rounded-[10px] px-3 text-sm font-bold text-ink-soft hover:text-foreground"
          >
            {t("back")}
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => (last ? skipTour?.() : nextStep())}
          className="pr ml-auto h-11 rounded-[10px] bg-primary px-4 text-sm font-semibold text-primary-ink"
        >
          {last ? t("done") : t("next")}
        </button>
        <button
          type="button"
          onClick={() => skipTour?.()}
          className="pr h-11 rounded-[10px] px-3 text-sm font-semibold text-ink-soft hover:text-foreground"
        >
          {t("skip")}
        </button>
      </div>
      {arrow}
    </div>
  );
}

/** Запускает тур сам, если сотрудник его ещё не видел. */
function AutoStart({ run }: { run: boolean }) {
  const { startNextStep, isNextStepVisible } = useNextStep();
  const started = useRef(false);
  useEffect(() => {
    if (!run || isNextStepVisible) return;
    // Даём первому экрану отрисоваться, иначе подсветка ловит пустое место.
    // Отметку ставим внутри таймера: в StrictMode эффект отыгрывается дважды,
    // и флаг, поставленный сразу, съел бы единственный запуск.
    const id = window.setTimeout(() => {
      if (started.current) return;
      started.current = true;
      startNextStep(TOUR);
    }, 700);
    return () => window.clearTimeout(id);
  }, [run, isNextStepVisible, startNextStep]);
  return null;
}

export function CabinetTour({
  run,
  steps,
  children,
}: {
  run: boolean;
  steps: TourStepSource[];
  children?: ReactNode;
}) {
  const t = useTranslations("cabinet.tour");
  const narrow = useNarrow();
  const finished = useRef(false);
  // Отметку о пройденном туре ставим сразу на клиенте: серверный флаг доедет
  // со следующей загрузкой страницы, а до тех пор тур всплывать не должен.
  const [done, setDone] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const mark = Number(window.localStorage.getItem(DONE_KEY) ?? 0);
      if (mark && Date.now() - mark < DONE_TTL_MS) setDone(true);
    });
    return () => cancelAnimationFrame(id);
  }, []);

  const finish = useCallback(
    (outcome: "completed" | "skipped", step: number) => {
      if (finished.current) return;
      finished.current = true;
      setDone(true);
      try {
        window.localStorage.setItem(DONE_KEY, String(Date.now()));
      } catch {
        // Приватный режим — хватит состояния в памяти.
      }
      void finishTourAction(outcome, step);
    },
    [],
  );

  if (done) return <>{children}</>;

  const tour = {
    tour: TOUR,
    steps: steps.map((source) => ({
      title: t(`steps.${source.key}.title`),
      content: t(`steps.${source.key}.text`),
      selector: (narrow && source.selectorNarrow) || source.selector,
      nextRoute: source.nextRoute,
      prevRoute: source.prevRoute,
      side: source.side ?? ("bottom" as const),
      pointerPadding: 8,
      pointerRadius: 18,
      selectorRetryAttempts: 12,
      selectorRetryDelay: 180,
      scrollOffset: 24,
    })),
  };

  return (
    <NextStepProvider>
      <NextStep
        steps={[tour]}
        cardComponent={TourCard}
        navigationAdapter={useNextAdapter}
        shadowRgb="42, 16, 51"
        shadowOpacity="0.55"
        onComplete={() => finish("completed", steps.length)}
        onSkip={(step) => finish(step + 1 >= steps.length ? "completed" : "skipped", step + 1)}
      >
        <AutoStart run={run} />
        {children}
      </NextStep>
    </NextStepProvider>
  );
}
