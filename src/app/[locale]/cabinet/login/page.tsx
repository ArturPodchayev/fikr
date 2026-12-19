import { Suspense } from "react";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BrandLogo } from "@/components/brand-logo";
import { LoginForm } from "@/components/cabinet/login-form";
import { MagicLinkForm } from "@/components/cabinet/login-options";
import { Link, redirect } from "@/i18n/navigation";
import { getCurrentMember } from "@/server/cabinet/auth";
import { LINK_TTL_MINUTES } from "@/server/cabinet/login-links";
import { mailEnabled } from "@/server/mail";
import { telegramLoginClient } from "@/server/users/telegram-login";
import { toLocale } from "../guard";

type Props = PageProps<"/[locale]/cabinet/login">;

export default function LoginPage(props: Props) {
  return (
    <div className="light flex flex-1 items-center justify-center bg-background px-4 py-12 text-foreground">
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
  if (await getCurrentMember()) redirect({ href: "/cabinet", locale });

  const query = await searchParams;
  const raw = Array.isArray(query.login) ? query.login[0] : query.login;
  const notice = (NOTICES as readonly string[]).includes(raw ?? "") ? (raw as Notice) : null;

  const t = await getTranslations("cabinet.login");
  const telegram = telegramLoginClient() !== null;
  const mail = mailEnabled();

  return (
    <div className="flex w-full max-w-sm flex-col gap-6 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
      <div className="flex flex-col gap-2">
        <Link href="/" className="text-lg">
          <BrandLogo />
        </Link>
        <h1 className="text-xl font-bold">{t("title")}</h1>
        <p className="text-sm text-stone-600">{t("lead")}</p>
      </div>

      {notice ? (
        <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
          {t(NOTICE_KEY[notice])}
        </p>
      ) : null}

      {telegram || mail ? (
        <div className="flex flex-col gap-4">
          <h2 className="text-sm font-bold text-stone-500">{t("personal")}</h2>
          {telegram ? (
            <a
              href={`/api/auth/telegram/start?cabinet=1&locale=${locale}`}
              className="pr rounded-full bg-brand px-5 py-2.5 text-center font-bold text-white"
            >
              {t("telegram")}
            </a>
          ) : null}
          {mail ? <MagicLinkForm minutes={LINK_TTL_MINUTES} /> : null}
        </div>
      ) : null}

      <details className="flex flex-col gap-4" open={!telegram && !mail}>
        <summary className="pr cursor-pointer text-sm font-bold text-stone-500">{t("fallback")}</summary>
        <div className="mt-4">
          <LoginForm />
        </div>
      </details>

      <p className="text-xs text-stone-500">{t("hint")}</p>
    </div>
  );
}
