import type { SVGProps } from "react";

/**
 * Иконки сайта: один стиль — штрих 1.5, скруглённые концы (см. DESIGN.md).
 * Инлайновые SVG вместо эмодзи и библиотек: ни лишних зависимостей, ни разнобоя.
 */

function base(props: SVGProps<SVGSVGElement>): SVGProps<SVGSVGElement> {
  return {
    viewBox: "0 0 16 16",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true,
    ...props,
  };
}

export function ArrowRight(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base(props)}>
      <path d="M2.75 8h10.5m0 0L9.5 4.25M13.25 8 9.5 11.75" />
    </svg>
  );
}

export function Check(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base(props)}>
      <path d="m3 8.5 3.2 3.2L13 5" />
    </svg>
  );
}

export function Cross(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base(props)}>
      <path d="m4.25 4.25 7.5 7.5m0-7.5-7.5 7.5" />
    </svg>
  );
}

export function Clock(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base(props)}>
      <circle cx="8" cy="8" r="5.75" />
      <path d="M8 5.25V8l1.9 1.9" />
    </svg>
  );
}

export function Signal(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base(props)}>
      <path d="M8 13.5V9.75" />
      <circle cx="8" cy="8.25" r="1.5" fill="currentColor" stroke="none" />
      <path d="M5.2 5.45a4 4 0 0 1 5.6 0M3.1 3.35a7 7 0 0 1 9.8 0" />
    </svg>
  );
}

export function Question(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base(props)}>
      <circle cx="8" cy="8" r="5.75" />
      <path d="M6.3 6.2a1.8 1.8 0 1 1 2.55 2.1c-.5.35-.85.6-.85 1.2" />
      <circle cx="8" cy="11.4" r="0.55" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function Minus(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...base(props)}>
      <path d="M4 8h8" />
    </svg>
  );
}

export function Star({ filled, ...props }: SVGProps<SVGSVGElement> & { filled?: boolean }) {
  return (
    <svg {...base(props)} fill={filled ? "currentColor" : "none"}>
      <path d="m8 2.2 1.7 3.6 3.8.5-2.8 2.7.7 3.8L8 11l-3.4 1.8.7-3.8-2.8-2.7 3.8-.5L8 2.2Z" />
    </svg>
  );
}

