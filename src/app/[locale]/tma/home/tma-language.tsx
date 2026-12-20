"use client";

import { useState } from "react";
import { getWebApp } from "@/components/site/tma-bridge";
import { haptic } from "@/components/site/tma-main";
import { saveLanguage } from "@/app/[locale]/me/lang-action";

const OPTIONS = [
  { lang: "uz", title: "O'zbekcha" },
  { lang: "ru", title: "Русский" },
] as const;

/** Cookie языка next-intl: по ней прокси решает, добавлять ли /ru. */
function rememberLocale(lang: "uz" | "ru"): void {
  document.cookie = `NEXT_LOCALE=${lang}; path=/; max-age=31536000; samesite=none; secure`;
}

/**
 * Язык в Mini App: выбор сразу подсвечивается, сохраняется в профиле (бот тоже
 * перейдёт на него) и страница перезагружается на нужном языке. Cookie next-intl
 * ставим сами: иначе адрес без /ru по старой cookie увёл бы обратно на русский.
 */
export function TmaLanguage({ locale }: { locale: "uz" | "ru" }) {
  const [chosen, setChosen] = useState<"uz" | "ru">(locale);

  const choose = async (lang: "uz" | "ru") => {
    if (lang === chosen) return;
    setChosen(lang);
    haptic("light");
    rememberLocale(lang);
    try {
      await saveLanguage(lang, getWebApp()?.initData ?? "");
    } catch {
      // Профиль не обновился — интерфейс всё равно переключаем.
    }
    window.location.replace(lang === "ru" ? "/ru/tma/home" : "/tma/home");
  };

  return (
    <div role="radiogroup" className="flex gap-1 rounded-[10px] bg-surface-soft p-0.5">
      {OPTIONS.map((o) => {
        const active = chosen === o.lang;
        return (
          <button
            key={o.lang}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => void choose(o.lang)}
            className={`pr h-8 rounded-[8px] px-3 text-sm font-semibold transition-colors ${
              active ? "bg-primary text-primary-ink" : "text-ink-faint"
            }`}
          >
            {o.title}
          </button>
        );
      })}
    </div>
  );
}
