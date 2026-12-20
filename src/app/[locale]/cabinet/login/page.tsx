import { Suspense } from "react";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BrandLogo } from "@/components/brand-logo";
import { LoginForm } from "@/components/cabinet/login-form";
import { safeNextPath } from "@/lib/next-path";
import { Link, redirect } from "@/i18n/navigation";
import { getCurrentMember } from "@/server/cabinet/auth";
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

/** Что пошло не так при старом личном входе: приезжает из /api/auth/telegram/callback. */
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

      {/* Один аккаунт на компанию: логин <slug>@cabinet.fikr.uz и пароль. */}
      <LoginForm next={next} />

      <p className="text-xs text-ink-faint">{t("hint")}</p>
    </div>
  );
}
