import { Suspense } from "react";
import { connection } from "next/server";
import { clientEnv } from "@/env";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BrandLogo } from "@/components/brand-logo";
import { LoginForm } from "@/components/cabinet/login-form";
import { MagicLinkForm } from "@/components/cabinet/login-options";
import { TelegramEntry } from "@/components/cabinet/telegram-entry";
import { botStartLink, CABINET_START_PAYLOAD } from "@/lib/bot-links";
import { safeNextPath } from "@/lib/next-path";
import { Link, redirect } from "@/i18n/navigation";
import { getCurrentMember } from "@/server/cabinet/auth";
import { LINK_TTL_MINUTES } from "@/server/cabinet/login-links";
import { mailEnabled } from "@/server/mail";
import { telegramLoginClient } from "@/server/users/telegram-login";
import { toLocale } from "../guard";

type Props = PageProps<"/[locale]/cabinet/login">;

export default function LoginPage(props: Props) {
  return (
    <div className="cab flex min-h-dvh flex-1 items-center justify-center bg-background px-4 py-12 text-foreground">
      <Suspense>
        <Login {...props} />
      </Suspense>
    </div>
  );
}

/** Что пошло не так при личном входе: приезжает из /api/auth/telegram/callback. */
const NOTICES = ["failed", "notfound", "unavailable", "expired"] as const;
type Notice = (typeof NOTICES)[number];
const NOTICE_KEY: Record<Notice, "failed" | "notFound" | "unavailable" | "expired"> = {
  failed: "failed",
  notfound: "notFound",
  unavailable: "unavailable",
  expired: "expired",
};

async function Login({ params, searchParams }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await connection();
  const query = await searchParams;
  // Куда вернуть после входа: страница, с которой человека сюда завернули.
  const next = safeNextPath(query.next, "");
  if (await getCurrentMember()) redirect({ href: next || "/cabinet", locale });

  const raw = Array.isArray(query.login) ? query.login[0] : query.login;
  const notice = (NOTICES as readonly string[]).includes(raw ?? "") ? (raw as Notice) : null;

  const t = await getTranslations("cabinet.login");
  const telegram = telegramLoginClient() !== null;
  const mail = mailEnabled();
  // Во встроенном браузере Telegram OIDC не работает — там вход идёт через бота.
  const bot = clientEnv.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME;

  return (
    <div className="flex w-full max-w-sm flex-col gap-6 rounded-[10px] border border-line bg-surface p-6">
      <div className="flex flex-col gap-2">
        <Link href="/" className="text-lg">
          <BrandLogo />
        </Link>
        <h1 className="text-xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-ink-soft">{t("lead")}</p>
      </div>

      {notice ? (
        <p role="alert" className="rounded-[10px] bg-danger-soft px-4 py-3 text-sm font-semibold text-danger">
          {t(NOTICE_KEY[notice])}
        </p>
      ) : null}

      {telegram || bot || mail ? (
        <div className="flex flex-col gap-4">
          <h2 className="text-sm font-semibold text-ink-faint">{t("personal")}</h2>
          {telegram || bot ? (
            <TelegramEntry
              web={`/api/auth/telegram/start?cabinet=1&locale=${locale}${next ? `&next=${encodeURIComponent(next)}` : ""}`}
              bot={bot ? botStartLink(bot, CABINET_START_PAYLOAD) : null}
              labels={{
                web: t("telegram"),
                hint: t("telegramHint"),
                bot: t("telegramBot"),
                botHint: t("telegramBotHint"),
              }}
            />
          ) : null}
          {mail ? <MagicLinkForm minutes={LINK_TTL_MINUTES} next={next} /> : null}
        </div>
      ) : null}

      <details className="flex flex-col gap-4" open={!telegram && !mail}>
        <summary className="pr cursor-pointer text-sm font-semibold text-ink-faint">{t("fallback")}</summary>
        <div className="mt-4">
          <LoginForm next={next} />
        </div>
      </details>

      <p className="text-xs text-ink-faint">{t("hint")}</p>
    </div>
  );
}
