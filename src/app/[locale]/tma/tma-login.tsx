"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { BrandLogo } from "@/components/brand-logo";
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
      tg?.setHeaderColor?.("#140818");
      tg?.setBackgroundColor?.("#140818");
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
      className="relative flex min-h-dvh flex-col items-center justify-center gap-5 overflow-hidden bg-background p-6 text-center"
      style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div
        aria-hidden
        className="glowb pointer-events-none absolute -top-40 left-1/2 h-[480px] w-[480px] -translate-x-1/2 bg-[radial-gradient(closest-side,rgba(138,28,124,0.55),transparent)]"
      />
      <p className="in relative text-3xl">
        <BrandLogo />
      </p>
      {failed ? (
        <p className="relative max-w-xs text-pretty text-sm text-ink-soft">{t("failed")}</p>
      ) : (
        <p className="in in-d1 relative flex items-center gap-4 text-sm text-ink-soft">
          <span aria-hidden className="relative grid size-6 place-items-center text-accent">
            <span className="rip" />
            <span className="rip rip-2" />
            <span className="size-2 rounded-full bg-accent" />
          </span>
          {t("loading")}
        </p>
      )}
    </main>
  );
}
