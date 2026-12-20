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
      // Те же значения, что у --background светлой темы в globals.css.
      tg?.setHeaderColor?.("#f6f4ef");
      tg?.setBackgroundColor?.("#f6f4ef");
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
      className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-background p-6 text-center"
      style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <p className="in text-3xl">
        <BrandLogo />
      </p>
      {failed ? (
        <p className="max-w-xs text-pretty text-sm text-ink-soft">{t("failed")}</p>
      ) : (
        <p className="in flex items-center gap-4 text-sm text-ink-soft">
          <span aria-hidden className="relative grid size-6 place-items-center text-ink-faint">
            <span className="rip" />
            <span className="rip rip-2" />
            <span className="size-2 rounded-full bg-ink-faint" />
          </span>
          {t("loading")}
        </p>
      )}
    </main>
  );
}
