import { connection } from "next/server";
import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import { BrandLogo } from "@/components/brand-logo";
import { clientEnv } from "@/env";
import { ableAttemptView, latestAbleAttempt } from "@/server/identity/able-id";
import { ableOutcome, ableResultLocale, ableReturnLinks } from "@/server/identity/able-result";
import { getCurrentUser } from "@/server/users/auth";
import { AbleOutcomeView } from "./outcome";

/**
 * Able ID редиректит на два статических URL (успех/ошибка) — attempt в URL не передаётся.
 * Берём последнюю попытку текущего пользователя: из неё же язык страницы и канал
 * (с сайта возвращаем в профиль сами, из мини-аппа — кнопкой в Telegram).
 */
export async function AbleResult({ kind }: { kind: "done" | "error" }) {
  await connection();
  const user = await getCurrentUser();
  const attempt = user ? await latestAbleAttempt(user.id) : null;
  const view = attempt ? ableAttemptView(attempt, new Date()) : null;

  const locale = ableResultLocale(attempt?.lang, (await cookies()).get("NEXT_LOCALE")?.value);
  const t = await getTranslations({ locale, namespace: "web.able" });
  const links = ableReturnLinks({ bot: clientEnv.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME, locale });
  const retry = locale === "ru" ? "/ru/me/able" : "/me/able";
  const outcome = ableOutcome(view?.status ?? null, kind);
  const error = view?.error ?? (kind === "error" ? "unavailable" : "expired");

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-start justify-center gap-3 p-6">
      <p className="mb-2 text-lg">
        <BrandLogo />
      </p>
      {user ? (
        <AbleOutcomeView
          initial={outcome}
          channel={attempt?.channel ?? null}
          telegramHref={links.telegram}
          siteHref={links.site}
          retryHref={retry}
          labels={{
            done: t("result.doneTitle"),
            doneText: t("result.doneText"),
            waiting: t("result.waiting"),
            waitingLong: t("result.waitingLong"),
            fail: t("result.failTitle"),
            failText: t(`errors.${error}`),
            backToBot: t("result.backToBot"),
            openSite: t("result.openSite"),
            retry: t("result.retry"),
          }}
        />
      ) : (
        <>
          <p className="text-pretty text-ink-soft">{t("result.anonymous")}</p>
          <div className="mt-2 flex w-full flex-col gap-2.5">
            {links.telegram ? (
              <a
                href={links.telegram}
                className="pr flex h-14 items-center justify-center rounded-[10px] bg-primary px-5 text-base font-semibold text-primary-ink"
              >
                {t("result.backToBot")}
              </a>
            ) : null}
            <a
              href={links.site}
              className="pr flex h-12 items-center justify-center rounded-[10px] border border-line-strong bg-surface px-5 text-sm font-semibold"
            >
              {t("result.openSite")}
            </a>
          </div>
        </>
      )}
    </main>
  );
}
