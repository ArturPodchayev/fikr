"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  appendTranscript,
  formatElapsed,
  RECORD_CONTENT_TYPE,
  RECORD_FILE_NAME,
  RECORD_MAX_BYTES,
  RECORD_MAX_SECONDS,
  recordingSupported,
} from "@/lib/voice-recorder";
import { concatFloat32, downsample, encodeWav, WAV_SAMPLE_RATE } from "@/lib/wav";
import { getWebApp } from "@/components/site/tma-bridge";

type Phase = "idle" | "recording" | "sending" | "denied" | "failed";

export interface VoiceInputLabels {
  start: string;
  stop: string;
  recognizing: string;
  recognized: string;
  denied: string;
  failed: string;
  /** Текст запасной кнопки, когда микрофона нет (Telegram на iPhone). */
  inBot: string;
}

/** Возможности браузера за время жизни страницы не меняются: подписка пустая. */
const subscribeNever = () => () => undefined;
const isSupported = () => recordingSupported(window);

/** Воркплет пишется строкой: отдельный файл в public для этого не нужен. */
const WORKLET_SOURCE = `
class Capture extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch && ch.length) this.port.postMessage(new Float32Array(ch));
    return true;
  }
}
registerProcessor('fikr-capture', Capture);
`;

interface Capture {
  stop: () => Promise<Float32Array>;
}

/**
 * Запись в WAV (PCM 16 кГц моно): AudioWorklet, а где его нет — ScriptProcessor.
 * MediaRecorder не используем: в Chrome он отдаёт webm, который Kotib не принимает.
 */
async function startCapture(stream: MediaStream, onTick: (samples: number) => void): Promise<Capture> {
  const Ctx: typeof AudioContext =
    window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  await ctx.resume();
  const source = ctx.createMediaStreamSource(stream);
  const chunks: Float32Array[] = [];
  let total = 0;
  const collect = (chunk: Float32Array) => {
    const resampled = downsample(chunk, ctx.sampleRate);
    chunks.push(resampled);
    total += resampled.length;
    onTick(total);
  };

  let disconnect: () => void;
  try {
    const url = URL.createObjectURL(new Blob([WORKLET_SOURCE], { type: "application/javascript" }));
    await ctx.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    const node = new AudioWorkletNode(ctx, "fikr-capture");
    node.port.onmessage = (e: MessageEvent<Float32Array>) => collect(e.data);
    source.connect(node);
    // Узел должен быть в графе, но звук в колонки не идёт: подключаем через «немой» усилитель.
    const mute = ctx.createGain();
    mute.gain.value = 0;
    node.connect(mute).connect(ctx.destination);
    disconnect = () => {
      node.port.onmessage = null;
      node.disconnect();
      mute.disconnect();
    };
  } catch {
    const node = ctx.createScriptProcessor(4096, 1, 1);
    node.onaudioprocess = (e) => collect(new Float32Array(e.inputBuffer.getChannelData(0)));
    source.connect(node);
    node.connect(ctx.destination);
    disconnect = () => {
      node.onaudioprocess = null;
      node.disconnect();
    };
  }

  return {
    stop: async () => {
      disconnect();
      source.disconnect();
      for (const track of stream.getTracks()) track.stop();
      await ctx.close().catch(() => undefined);
      return concatFloat32(chunks);
    },
  };
}

/**
 * Кнопка микрофона рядом с полем отзыва: запись → /api/stt (Kotib AI) → текст
 * дописывается в поле, человек правит его сам. Аудио нигде не сохраняем.
 * Нет микрофона (Telegram на iPhone) — вместо кнопки ссылка на бота.
 */
export function VoiceInput({
  value,
  onChange,
  onCompany,
  lang,
  labels,
  botUrl,
}: {
  value: string;
  onChange: (next: string) => void;
  /** Компания, услышанная в голосовом: подставляем, если поле пустое. */
  onCompany?: (slug: string) => void;
  /** Передаём, только если язык выбран человеком; иначе провайдер определит сам. */
  lang?: "uz" | "ru";
  labels: VoiceInputLabels;
  /** Ссылка на чат бота для записи голосового, когда микрофон недоступен. */
  botUrl: string;
}) {
  const supported = useSyncExternalStore(subscribeNever, isSupported, () => false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [elapsed, setElapsed] = useState(0);
  const [done, setDone] = useState(false);
  const capture = useRef<Capture | null>(null);
  const stopping = useRef(false);

  useEffect(
    () => () => {
      void capture.current?.stop();
    },
    [],
  );

  const send = useCallback(
    async (wav: Uint8Array, seconds: number) => {
      if (wav.length <= 44 || wav.length > RECORD_MAX_BYTES) {
        setPhase("failed");
        return;
      }
      setPhase("sending");
      const form = new FormData();
      form.append("audio", new Blob([wav as BlobPart], { type: RECORD_CONTENT_TYPE }), RECORD_FILE_NAME);
      form.append("seconds", String(Math.round(seconds)));
      if (lang) form.append("lang", lang);
      // В Mini App cookie может не дойти — тогда вход по подписанному initData.
      const initData = getWebApp()?.initData;
      if (initData) form.append("initData", initData);
      try {
        const res = await fetch("/api/stt", { method: "POST", body: form });
        const data = (await res.json().catch(() => ({}))) as { text?: string; companySlug?: string | null };
        if (!res.ok || !data.text) {
          setPhase("failed");
          return;
        }
        onChange(appendTranscript(value, data.text));
        if (data.companySlug) onCompany?.(data.companySlug);
        setDone(true);
        setPhase("idle");
      } catch {
        setPhase("failed");
      }
    },
    [lang, onChange, onCompany, value],
  );

  const stop = useCallback(async () => {
    const current = capture.current;
    if (!current || stopping.current) return;
    stopping.current = true;
    capture.current = null;
    const samples = await current.stop();
    stopping.current = false;
    await send(encodeWav(samples), samples.length / WAV_SAMPLE_RATE);
  }, [send]);

  const start = useCallback(async () => {
    setDone(false);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setPhase("denied");
      return;
    }
    try {
      capture.current = await startCapture(stream, (samples) => {
        const seconds = samples / WAV_SAMPLE_RATE;
        setElapsed(seconds);
        // Авто-стоп на пяти минутах — дальше Kotib файл всё равно не примет.
        if (seconds >= RECORD_MAX_SECONDS) void stop();
      });
    } catch {
      for (const track of stream.getTracks()) track.stop();
      setPhase("failed");
      return;
    }
    setElapsed(0);
    setPhase("recording");
  }, [stop]);

  if (!supported) {
    return (
      <a
        href={botUrl}
        target="_blank"
        rel="noreferrer"
        className="pr inline-flex h-11 items-center gap-2 self-start rounded-[10px] border border-line-strong bg-surface px-4 text-sm font-semibold"
      >
        <svg viewBox="0 0 16 16" fill="none" aria-hidden className="size-4">
          <rect x="5.6" y="1.8" width="4.8" height="8" rx="2.4" stroke="currentColor" strokeWidth="1.6" />
          <path d="M3.2 7.6a4.8 4.8 0 0 0 9.6 0M8 12.4v2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
        {labels.inBot}
      </a>
    );
  }

  return (
    <div className="flex flex-col items-start gap-1.5">
      {phase === "recording" ? (
        <button
          type="button"
          onClick={() => void stop()}
          className="pr inline-flex h-11 items-center gap-2 rounded-[10px] bg-danger-soft px-4 text-sm font-semibold text-danger"
        >
          <span aria-hidden className="size-2.5 animate-pulse rounded-full bg-danger" />
          {labels.stop} · <span className="tabular-nums">{formatElapsed(elapsed)}</span>
        </button>
      ) : phase === "sending" ? (
        <span className="inline-flex h-11 items-center gap-2 rounded-[10px] bg-surface-soft px-4 text-sm text-ink-soft">
          <span
            aria-hidden
            className="size-3.5 animate-spin rounded-full border-2 border-line border-t-foreground"
          />
          {labels.recognizing}
        </span>
      ) : (
        <button
          type="button"
          onClick={() => void start()}
          className="pr inline-flex h-11 items-center gap-2 rounded-[10px] border border-line-strong bg-surface px-4 text-sm font-semibold"
        >
          <svg viewBox="0 0 16 16" fill="none" aria-hidden className="size-4">
          <rect x="5.6" y="1.8" width="4.8" height="8" rx="2.4" stroke="currentColor" strokeWidth="1.6" />
          <path d="M3.2 7.6a4.8 4.8 0 0 0 9.6 0M8 12.4v2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
          {labels.start}
        </button>
      )}
      {phase === "denied" ? <p className="text-xs text-danger">{labels.denied}</p> : null}
      {phase === "failed" ? <p className="text-xs text-danger">{labels.failed}</p> : null}
      {done ? <p className="text-xs text-ink-soft">{labels.recognized}</p> : null}
    </div>
  );
}
