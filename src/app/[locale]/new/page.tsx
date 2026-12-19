import { Suspense } from "react";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { clientEnv } from "@/env";
import { LoginButtons } from "@/components/site/login-buttons";
import { BlockSkeleton, botStartUrl, SiteShell } from "@/components/site/site-shell";
import { getCatalog } from "@/server/companies/catalog";
import { getCurrentUser } from "@/server/users/auth";
import { telegramLoginClient } from "@/server/users/telegram-login";
import { accepted } from "@/server/offer/consent";
import { toLocale } from "../cabinet/guard";
import { NewForm } from "./new-form";

type Props = PageProps<"/[locale]/new">;

export async function generateMetadata({ params }: Props) {
  const t = await getTranslations({ locale: toLocale((await params).locale), namespace: "web.new" });
  return { title: `${t("title")} — fikrhaq` };
}

export default function NewComplaintPage(props: Props) {
  return (
    <Suspense fallback={<BlockSkeleton lines={4} />}>
      <New {...props} />
    </Suspense>
  );
}

/** Форма нового отзыва на сайте и в Mini App: вход по номеру обязателен. */
async function New({ params, searchParams }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await connection();
  const t = await getTranslations("web.new");
  const tm = await getTranslations("web.me");
  const tv = await getTranslations("web.voice");
  const user = await getCurrentUser();
  const bot = botStartUrl();
  const to = await getTranslations("web.new.offer");
  const offerHref = locale === "ru" ? "/ru/offer" : "/offer";

  if (!user || !user.verifiedAt) {
    return (
      <SiteShell hideComplain>
        <section className="in mx-auto flex w-full max-w-md flex-col gap-4 rounded-3xl bg-surface p-6">
          <h1 className="text-2xl font-extrabold tracking-[-0.03em]">{t("title")}</h1>
          {/* Логин без причины — стена. Поэтому сначала причина, потом кнопка. */}
          <p className="text-pretty text-ink-soft">{user ? t("verifyLead") : t("loginLead")}</p>
          <ul className="flex flex-col gap-2 border-y border-line py-4 text-sm text-ink-soft">
            {[t("promise1"), t("promise2"), t("promise3")].map((line) => (
              <li key={line} className="flex items-start gap-2.5">
                <svg viewBox="0 0 16 16" fill="none" aria-hidden className="mt-0.5 size-4 flex-none text-accent">
                  <path
                    d="M3.5 8.4 6.6 11.5 12.5 5"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="text-pretty">{line}</span>
              </li>
            ))}
          </ul>
          {user ? null : (
            <LoginButtons
              locale={locale}
              bot={
                telegramLoginClient() !== null
                  ? (clientEnv.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ?? null)
                  : null
              }
              labels={{
                telegram: tm("loginTelegram"),
                openApp: tm("loginOpenApp"),
                loginLink: tm("loginLink"),
                inAppHint: tm("loginInAppHint"),
                soon: tm("loginSoon"),
              }}
            />
          )}
          {bot ? (
            <a href={bot} className="w-fit text-sm font-semibold text-accent hover:underline">
              {t("openBot")}
            </a>
          ) : null}
        </section>
      </SiteShell>
    );
  }

  const catalog = await getCatalog();
  // Со страницы компании приходит ?company=<slug>: поле заполняется сразу.
  const askedSlug = (await searchParams).company;
  const preset = catalog.companies.find(
    (c) => c.slug === (Array.isArray(askedSlug) ? askedSlug[0] : askedSlug),
  );

  return (
    <SiteShell hideComplain>
      <section className="in mx-auto flex w-full max-w-2xl flex-col gap-5 rounded-3xl bg-surface p-5 sm:p-7">
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-extrabold tracking-[-0.03em] sm:text-3xl">{t("title")}</h1>
          <p className="text-pretty text-ink-soft">{t("lead")}</p>
        </div>
        <NewForm
          locale={locale}
          offer={
            accepted(user.offerVersion)
              ? null
              : {
                  href: offerHref,
                  label: to("consent"),
                  link: to("consentLink"),
                  after: to("consentAfter"),
                  required: to("required"),
                }
          }
          companies={catalog.companies.map((c) => ({ slug: c.slug, name: c.name, aliases: c.aliases }))}
          preset={preset ? { slug: preset.slug, name: preset.name } : null}
          botUrl={bot ?? "https://t.me/"}
          labels={{
            company: t("company"),
            companyPlaceholder: t("companyPlaceholder"),
            companyHint: t("companyHint"),
            companyNotFound: t("companyNotFound"),
            text: t("text"),
            textPlaceholder: t("textPlaceholder"),
            when: t("when"),
            whenPlaceholder: t("whenPlaceholder"),
            ask: t("ask"),
            askPlaceholder: t("askPlaceholder"),
            photo: t("photo"),
            photoHint: t("photoHint"),
            photoPick: t("photoPick"),
            photoClear: t("photoClear"),
            submit: t("submit"),
            sending: t("sending"),
            beforeSubmit: t("beforeSubmit"),
            errors: {
              unauthorized: t("errors.unauthorized"),
              short: t("errors.short"),
              long: t("errors.long"),
              company: t("errors.company"),
              limit_hour: t("errors.limitHour"),
              limit_day: t("errors.limitDay"),
              failed: t("errors.failed"),
              photo_type: t("errors.photoType"),
              photo_big: t("errors.photoBig"),
              photo_rejected: t("errors.photoRejected"),
              photo_failed: t("errors.photoFailed"),
            },
            needs: {
              event: t("needs.event"),
              when_or_ask: t("needs.whenOrAsk"),
              company: t("needs.company"),
              thanks_who: t("needs.thanksWho"),
              thanks_what: t("needs.thanksWhat"),
            },
            blocked: {
              insult: t("blocked.insult"),
              private_person: t("blocked.privatePerson"),
              ad: t("blocked.ad"),
            },
            voice: {
              start: tv("start"),
              stop: tv("stop"),
              recognizing: tv("recognizing"),
              recognized: tv("recognized"),
              denied: tv("denied"),
              failed: tv("failed"),
              inBot: tv("inBot"),
            },
          }}
        />
      </section>
    </SiteShell>
  );
}
