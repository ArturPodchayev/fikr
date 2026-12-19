import { Suspense } from "react";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BrandLogo } from "@/components/brand-logo";
import { JoinByEmailForm } from "@/components/cabinet/join-form";
import { Link } from "@/i18n/navigation";
import { findInvite, INVITE_TTL_HOURS } from "@/server/cabinet/invites";
import { LINK_TTL_MINUTES } from "@/server/cabinet/login-links";
import { mailEnabled } from "@/server/mail";
import { telegramLoginClient } from "@/server/users/telegram-login";
import { toLocale } from "../../guard";

type Props = PageProps<"/[locale]/cabinet/join/[token]">;

/**
 * Приём приглашения: по ссылке сотрудник заводит личный вход — Telegram или
 * почту. Ссылка одноразовая и живёт 72 часа; какие способы входа показывать,
 * решают ключи окружения, а не флаги интерфейса.
 */
export default function JoinPage(props: Props) {
  return (
    <div className="light flex flex-1 items-center justify-center bg-background px-4 py-12 text-foreground">
      <Suspense>
        <Join {...props} />
      </Suspense>
    </div>
  );
}

const ERRORS = ["invite", "telegramTaken", "emailTaken", "failed"] as const;
type JoinError = (typeof ERRORS)[number];

async function Join({ params, searchParams }: Props) {
  const { locale: rawLocale, token } = await params;
  const locale = toLocale(rawLocale);
  setRequestLocale(locale);
  await connection();

  const query = await searchParams;
  const raw = Array.isArray(query.error) ? query.error[0] : query.error;
  const error = (ERRORS as readonly string[]).includes(raw ?? "") ? (raw as JoinError) : null;

  const t = await getTranslations("cabinet.join");
  const invite = await findInvite(token);
  const telegram = telegramLoginClient() !== null;
  const mail = mailEnabled();

  return (
    <div className="flex w-full max-w-sm flex-col gap-6 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
      <Link href="/" className="text-lg">
        <BrandLogo />
      </Link>

      {!invite ? (
        <>
          <h1 className="text-xl font-bold">{t("error.invite", { hours: INVITE_TTL_HOURS })}</h1>
          <Link href="/cabinet/login" className="text-sm font-bold text-brand hover:underline">
            {t("toLogin")}
          </Link>
        </>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <h1 className="text-xl font-bold">{t("title", { company: invite.companyName })}</h1>
            <p className="text-sm text-stone-600">{t("lead", { hours: INVITE_TTL_HOURS })}</p>
          </div>

          {error ? (
            <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
              {t(`error.${error}`, { hours: INVITE_TTL_HOURS })}
            </p>
          ) : null}

          {telegram ? (
            <div className="flex flex-col gap-2">
              <a
                href={`/api/auth/telegram/start?cabinet=1&locale=${locale}&invite=${encodeURIComponent(token)}`}
                className="pr rounded-full bg-brand px-5 py-2.5 text-center font-bold text-white"
              >
                {t("telegram")}
              </a>
              <p className="text-xs text-stone-500">{t("telegramHint")}</p>
            </div>
          ) : null}

          {mail ? (
            <div className="flex flex-col gap-3 border-t border-stone-200 pt-5">
              <h2 className="text-sm font-bold text-stone-500">{t("emailTitle")}</h2>
              <JoinByEmailForm token={token} minutes={LINK_TTL_MINUTES} hours={INVITE_TTL_HOURS} />
            </div>
          ) : null}

          {!telegram && !mail ? <p className="text-sm text-stone-600">{t("noWays")}</p> : null}
        </>
      )}
    </div>
  );
}
