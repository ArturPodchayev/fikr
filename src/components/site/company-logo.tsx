"use client";

import { useState } from "react";

/**
 * Логотип компании из внешнего favicon-сервиса.
 * При 404 показываем буквенный аватар, а не системную «битую картинку».
 */
export function CompanyLogo({
  src,
  name,
  size = 60,
}: {
  src: string | null;
  name: string;
  size?: number;
}) {
  const [broken, setBroken] = useState(false);
  const px = `${size}px`;

  if (!src || broken) {
    return (
      <span
        aria-hidden
        style={{ width: px, height: px, fontSize: `${Math.round(size * 0.4)}px` }}
        className="grid flex-none place-items-center rounded-full bg-petal font-extrabold text-primary-ink"
      >
        {name.charAt(0)}
      </span>
    );
  }
  return (
    // next/image потребовал бы remotePatterns ради картинки в 64px.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      onError={() => setBroken(true)}
      style={{ width: px, height: px }}
      className="shrink-0 rounded-full border border-line bg-surface object-contain p-2"
    />
  );
}
