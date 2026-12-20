"use client";

import { useId, useRef, useState } from "react";

/**
 * Топ-тем недели столбиками. Рисуем настоящий SVG — он же и выгружается в PNG:
 * картинка в точности повторяет то, что видно на экране, и не зависит ни от
 * одной библиотеки. Вторая версия графика «для экспорта» рассинхронизировалась
 * бы с первой через день.
 */

export interface TopicBar {
  label: string;
  count: number;
  prev: number;
}

/**
 * Цвета берём токенами с запасным значением: в браузере график следует теме,
 * а при выгрузке в PNG (SVG сериализуется и рисуется как картинка, без CSS
 * страницы) var() падает на запасной светлый цвет — ровно на белом фоне PNG.
 */
const INK = "var(--foreground, #16141a)";
const META = "var(--ink-faint, #6a6670)";
const GRID = "var(--line, #e4e0d8)";
const BAR = "var(--line-strong, #cdc8be)";
const BAR_LEAD = "var(--accent, #8a1c7c)";

const W = 760;
const H = 372;
const PAD = { top: 56, right: 16, bottom: 100, left: 40 };
const PLOT_W = W - PAD.left - PAD.right;
const PLOT_H = H - PAD.top - PAD.bottom;

/** Перенос подписи по словам: в SVG нет переноса строк. */
function wrap(label: string, perLine: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of label.split(" ")) {
    if (line && (line + " " + word).length > perLine) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, 2);
}

export function TopicsChart({
  bars,
  title,
  caption,
  source,
  downloadName,
  downloadLabel,
  prevLabel,
}: {
  bars: TopicBar[];
  /** Заголовок внутри картинки: PNG уходит в публикацию отдельно от страницы. */
  title: string;
  caption: string;
  /** Откуда данные — тоже внутри картинки, иначе её процитируют без источника. */
  source: string;
  downloadName: string;
  downloadLabel: string;
  /** Подпись к бледному столбику прошлой недели. */
  prevLabel: string;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [busy, setBusy] = useState(false);
  const titleId = useId();

  const max = Math.max(1, ...bars.flatMap((b) => [b.count, b.prev]));
  // Ширину текста в SVG не измерить без отрисовки: 5.8px на знак — запас для
  // Onest 11px, при котором вторая метка легенды не наезжает на первую.
  const legendX = PAD.left + 16 + Math.round(caption.length * 5.8) + 24;
  const step = PLOT_W / Math.max(1, bars.length);
  const barW = Math.min(64, step * 0.34);

  /** SVG → canvas → PNG. Шрифт в картинке системный: встраивать ttf ради экспорта незачем. */
  async function download() {
    const svg = svgRef.current;
    if (!svg || busy) return;
    setBusy(true);
    try {
      const source = new XMLSerializer().serializeToString(svg);
      const blob = new Blob([source], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      try {
        const image = new Image();
        await new Promise<void>((resolve, reject) => {
          image.onload = () => resolve();
          image.onerror = () => reject(new Error("svg не отрисовался"));
          image.src = url;
        });
        const scale = 2;
        const canvas = document.createElement("canvas");
        canvas.width = W * scale;
        canvas.height = H * scale;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        const png = canvas.toDataURL("image/png");
        const link = document.createElement("a");
        link.href = png;
        link.download = downloadName;
        link.click();
      } finally {
        URL.revokeObjectURL(url);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <figure className="flex flex-col gap-2">
      <div className="-mx-1 overflow-x-auto px-1">
        <svg
          ref={svgRef}
          xmlns="http://www.w3.org/2000/svg"
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-labelledby={titleId}
          className="h-auto w-full min-w-[560px]"
          style={{ fontFamily: "Onest, system-ui, sans-serif" }}
        >
          <title id={titleId}>{title}</title>
          <rect width={W} height={H} fill="var(--surface, #ffffff)" />
          <text x={PAD.left} y={28} fontSize={15} fontWeight={700} fill={INK}>
            {title}
          </text>
          {[0, 0.5, 1].map((t) => {
            const y = PAD.top + PLOT_H - PLOT_H * t;
            return (
              <g key={t}>
                <line x1={PAD.left} x2={W - PAD.right} y1={y} y2={y} stroke={GRID} strokeWidth={1} />
                <text x={PAD.left - 8} y={y + 4} textAnchor="end" fontSize={11} fill={META}>
                  {Math.round(max * t)}
                </text>
              </g>
            );
          })}
          {bars.map((bar, i) => {
            const x = PAD.left + step * i + step / 2;
            const h = (bar.count / max) * PLOT_H;
            const hPrev = (bar.prev / max) * PLOT_H;
            return (
              <g key={bar.label}>
                <rect
                  className="gy"
                  style={{ animationDelay: `${i * 60}ms` }}
                  x={x - barW - 2}
                  y={PAD.top + PLOT_H - h}
                  width={barW}
                  height={Math.max(h, 1)}
                  rx={2}
                  fill={BAR_LEAD}
                />
                <rect
                  className="gy"
                  style={{ animationDelay: `${i * 60 + 30}ms` }}
                  x={x + 2}
                  y={PAD.top + PLOT_H - hPrev}
                  width={barW}
                  height={Math.max(hPrev, 1)}
                  rx={2}
                  fill={BAR}
                />
                <text
                  x={x - barW / 2 - 2}
                  y={PAD.top + PLOT_H - h - 7}
                  textAnchor="middle"
                  fontSize={13}
                  fontWeight={700}
                  fill={INK}
                >
                  {bar.count}
                </text>
                <text
                  x={x + barW / 2 + 2}
                  y={PAD.top + PLOT_H - hPrev - 7}
                  textAnchor="middle"
                  fontSize={12}
                  fill={META}
                >
                  {bar.prev}
                </text>
                {wrap(bar.label, 14).map((line, j) => (
                  <text
                    key={line}
                    x={x}
                    y={PAD.top + PLOT_H + 20 + j * 14}
                    textAnchor="middle"
                    fontSize={12}
                    fill={INK}
                  >
                    {line}
                  </text>
                ))}
              </g>
            );
          })}
          <g>
            <rect x={PAD.left} y={H - 22} width={10} height={10} rx={2} fill={BAR_LEAD} />
            <text x={PAD.left + 16} y={H - 13} fontSize={11} fill={META}>
              {caption}
            </text>
            <rect x={legendX} y={H - 22} width={10} height={10} rx={2} fill={BAR} />
            <text x={legendX + 16} y={H - 13} fontSize={11} fill={META}>
              {prevLabel}
            </text>
          </g>
          <text x={PAD.left} y={H - 40} fontSize={10} fill={META}>
            {source}
          </text>
        </svg>
      </div>
      <button
        type="button"
        onClick={download}
        disabled={busy}
        className="pr inline-flex h-11 items-center self-start rounded-[10px] border border-line-strong bg-surface px-4 text-sm font-semibold disabled:opacity-60"
      >
        {busy ? "…" : downloadLabel}
      </button>
    </figure>
  );
}
