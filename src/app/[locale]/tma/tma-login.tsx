"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";

type TelegramWebApp = { initData: string; ready(): void; expand(): void };

/** initData: из window.Telegram.WebApp или из #tgWebAppData (Telegram кладёт его в hash). */
function readInitData(): string {
  const tg = (window as unknown as { Telegram?: { WebApp?: TelegramWebApp } }).Telegram?.WebApp;
  if (tg?.initData) return tg.initData;
  return new URLSearchParams(window.location.hash.slice(1)).get("tgWebAppData") ?? "";
}

export function TmaLogin() {
  const t = useTranslations("web.tma");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-web-app.js";
    script.async = true;
    const login = async () => {
      const tg = (window as unknown as { Telegram?: { WebApp?: TelegramWebApp } }).Telegram?.WebApp;
      tg?.ready();
      tg?.expand();
      const initData = readInitData();
      if (!initData) return setFailed(true);
      const res = await fetch("/api/auth/tma", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ initData }),
        credentials: "include",
      }).catch(() => null);
      if (!res?.ok) return setFailed(true);
      const { lang } = (await res.json()) as { lang?: string };
      window.location.replace(lang === "ru" ? "/ru/me" : "/me");
    };
    script.onload = () => void login();
    script.onerror = () => void login();
    document.head.appendChild(script);
  }, []);

  return (
    <main className="flex min-h-dvh items-center justify-center p-6 text-center text-stone-600">
      {failed ? t("failed") : t("loading")}
    </main>
  );
}
