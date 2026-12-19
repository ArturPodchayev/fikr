"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { getWebApp, TMA_FLAG } from "@/components/site/tma-bridge";

/** initData: из window.Telegram.WebApp или из #tgWebAppData (Telegram кладёт его в hash). */
function readInitData(): string {
  const tg = getWebApp();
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
    script.dataset.tma = "1";
    const login = async () => {
      const tg = getWebApp();
      tg?.ready();
      tg?.expand();
      tg?.setHeaderColor?.("#f8f8f6");
      tg?.setBackgroundColor?.("#f8f8f6");
      const initData = readInitData();
      if (!initData) return setFailed(true);
      const res = await fetch("/api/auth/tma", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ initData }),
        credentials: "include",
      }).catch(() => null);
      if (!res?.ok) return setFailed(true);
      sessionStorage.setItem(TMA_FLAG, "1");
      const { lang } = (await res.json()) as { lang?: string };
      window.location.replace(lang === "ru" ? "/ru/me" : "/me");
    };
    script.onload = () => void login();
    script.onerror = () => void login();
    document.head.appendChild(script);
  }, []);

  return (
    <main
      className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-background p-6 text-center"
      style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <p className="text-2xl font-bold tracking-tight">
        fikr<span className="text-brand">.uz</span>
      </p>
      {failed ? (
        <p className="max-w-xs text-pretty text-sm text-ink-soft">{t("failed")}</p>
      ) : (
        <p className="flex items-center gap-2 text-sm text-ink-soft">
          <span className="inline-block size-2 animate-pulse rounded-full bg-brand" aria-hidden />
          {t("loading")}
        </p>
      )}
    </main>
  );
}
