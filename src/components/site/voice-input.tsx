"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  appendTranscript,
  fileNameFor,
  formatElapsed,
  pickAudioMime,
  RECORD_MAX_BYTES,
  RECORD_MAX_SECONDS,
  recordingSupported,
} from "@/lib/voice-recorder";

type Phase = "idle" | "recording" | "sending" | "denied" | "failed";

export interface VoiceInputLabels {
  start: string;
  stop: string;
  recognizing: string;
  recognized: string;
  denied: string;
  failed: string;
}

/** Возможности браузера за время жизни страницы не меняются: подписка пустая. */
const subscribeNever = () => () => undefined;
const isSupported = () => recordingSupported(window);

/**
 * Кнопка 🎙 рядом с полем отзыва: запись → /api/stt → текст дописывается
 * в textarea, человек правит его сам. Без MediaRecorder кнопки нет вовсе.
 */
export function VoiceInput({
  value,
  onChange,
  lang,
  labels,
}: {
  value: string;
  onChange: (next: string) => void;
  /** Передаём, только если язык выбран человеком; иначе провайдер определит сам. */
  lang?: "uz" | "ru";
  labels: VoiceInputLabels;
}) {
  const supported = useSyncExternalStore(subscribeNever, isSupported, () => false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [elapsed, setElapsed] = useState(0);
  const [done, setDone] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopTimer = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  }, []);

  useEffect(() => () => stopTimer(), [stopTimer]);

  const send = useCallback(
    async (blob: Blob, seconds: number) => {
      if (blob.size === 0 || blob.size > RECORD_MAX_BYTES) {
        setPhase("failed");
        return;
      }
      setPhase("sending");
      const form = new FormData();
      form.append("audio", blob, fileNameFor(blob.type));
      form.append("seconds", String(Math.round(seconds)));
      if (lang) form.append("lang", lang);
      try {
        const res = await fetch("/api/stt", { method: "POST", body: form });
        const data = (await res.json().catch(() => ({}))) as { text?: string };
        if (!res.ok || !data.text) {
          setPhase("failed");
          return;
        }
        onChange(appendTranscript(value, data.text));
        setDone(true);
        setPhase("idle");
      } catch {
        setPhase("failed");
      }
    },
    [lang, onChange, value],
  );

  const stop = useCallback(() => {
    recorder.current?.state === "recording" && recorder.current.stop();
  }, []);

  const start = useCallback(async () => {
    setDone(false);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setPhase("denied");
      return;
    }
    const mimeType = pickAudioMime(MediaRecorder.isTypeSupported.bind(MediaRecorder));
    const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const chunks: Blob[] = [];
    const startedAt = Date.now();
    rec.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data);
    rec.onstop = () => {
      stopTimer();
      for (const track of stream.getTracks()) track.stop();
      void send(new Blob(chunks, { type: mimeType ?? rec.mimeType }), (Date.now() - startedAt) / 1000);
    };
    recorder.current = rec;
    rec.start();
    setPhase("recording");
    setElapsed(0);
    timer.current = setInterval(() => {
      const seconds = Math.floor((Date.now() - startedAt) / 1000);
      setElapsed(seconds);
      // Авто-стоп на пяти минутах — дальше Kotib файл всё равно не примет.
      if (seconds >= RECORD_MAX_SECONDS) rec.state === "recording" && rec.stop();
    }, 500);
  }, [send, stopTimer]);

  if (!supported) return null;

  return (
    <div className="flex flex-col items-start gap-1.5">
      {phase === "recording" ? (
        <button
          type="button"
          onClick={stop}
          className="pr inline-flex items-center gap-2 rounded-full bg-danger-soft px-4 py-2 text-sm font-bold text-danger"
        >
          <span aria-hidden className="size-2.5 animate-pulse rounded-full bg-danger" />
          {labels.stop} · <span className="tabular-nums">{formatElapsed(elapsed)}</span>
        </button>
      ) : phase === "sending" ? (
        <span className="inline-flex items-center gap-2 rounded-full bg-surface-soft px-4 py-2 text-sm text-ink-soft">
          <span
            aria-hidden
            className="size-3.5 animate-spin rounded-full border-2 border-line border-t-accent"
          />
          {labels.recognizing}
        </span>
      ) : (
        <button
          type="button"
          onClick={() => void start()}
          className="pr inline-flex items-center gap-2 rounded-full bg-surface-soft px-4 py-2 text-sm font-semibold"
        >
          <span aria-hidden>🎙</span>
          {labels.start}
        </button>
      )}
      {phase === "denied" ? <p className="text-xs text-danger">{labels.denied}</p> : null}
      {phase === "failed" ? <p className="text-xs text-danger">{labels.failed}</p> : null}
      {done ? <p className="text-xs text-ink-soft">{labels.recognized}</p> : null}
    </div>
  );
}
