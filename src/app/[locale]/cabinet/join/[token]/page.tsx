import { Suspense } from "react";
import { connection } from "next/server";
import { clientEnv } from "@/env";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BrandLogo } from "@/components/brand-logo";
import { JoinByEmailForm } from "@/components/cabinet/join-form";
import { TelegramEntry } from "@/components/cabinet/telegram-entry";
import { botStartLink, CABINET_JOIN_PREFIX } from "@/lib/bot-links";
import { Link, redirect } from "@/i18n/navigation";
import { findInvite, INVITE_TTL_HOURS, INVITES_ENABLED } from "@/server/cabinet/invites";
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
    <div className="cab flex min-h-dvh flex-1 items-center justify-center bg-background px-4 py-12 text-foreground">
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
  // Личные приглашения выключены: вход только логином и паролем компании.
  if (!INVITES_ENABLED) redirect({ href: "/cabinet/login", locale });

  const query = await searchParams;
  const raw = Array.isArray(query.error) ? query.error[0] : query.error;
  const error = (ERRORS as readonly string[]).includes(raw ?? "") ? (raw as JoinError) : null;

  const t = await getTranslations("cabinet.join");
  const invite = await findInvite(token);
  const telegram = telegramLoginClient() !== null;
  const mail = mailEnabled();
  // Во встроенном браузере Telegram OIDC мёртв: туда подставляем ссылку в бота,
  // он принимает приглашение сам — Telegram-id ему подтверждает Telegram.
  const bot = clientEnv.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME;

  return (
    <div className="flex w-full max-w-sm flex-col gap-6 rounded-[10px] border border-line bg-surface p-6">
      <Link href="/" className="text-lg">
        <BrandLogo />
      </Link>

      {!invite ? (
        <>
          <h1 className="text-xl font-semibold">{t("error.invite", { hours: INVITE_TTL_HOURS })}</h1>
          <Link href="/cabinet/login" className="text-sm font-semibold text-accent hover:underline">
            {t("toLogin")}
          </Link>
        </>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <h1 className="text-xl font-semibold">{t("title", { company: invite.companyName })}</h1>
            <p className="text-sm text-ink-soft">{t("lead", { hours: INVITE_TTL_HOURS })}</p>
          </div>

          {error ? (
            <p role="alert" className="rounded-[10px] bg-danger-soft px-4 py-3 text-sm font-semibold text-danger">
              {t(`error.${error}`, { hours: INVITE_TTL_HOURS })}
            </p>
          ) : null}

          {telegram || bot ? (
            <TelegramEntry
              web={`/api/auth/telegram/start?cabinet=1&locale=${locale}&invite=${encodeURIComponent(token)}`}
              bot={bot ? botStartLink(bot, `${CABINET_JOIN_PREFIX}${token}`) : null}
              labels={{
                web: t("telegram"),
                hint: t("telegramHint"),
                bot: t("telegramBot"),
                botHint: t("telegramBotHint"),
              }}
            />
          ) : null}

          {mail ? (
            <div className="flex flex-col gap-3 border-t border-line pt-5">
              <h2 className="text-sm font-semibold text-ink-faint">{t("emailTitle")}</h2>
              <JoinByEmailForm token={token} minutes={LINK_TTL_MINUTES} hours={INVITE_TTL_HOURS} />
            </div>
          ) : null}

          {!telegram && !bot && !mail ? <p className="text-sm text-ink-soft">{t("noWays")}</p> : null}
        </>
      )}
    </div>
  );
}
