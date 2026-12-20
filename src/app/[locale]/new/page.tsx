import { Suspense } from "react";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { clientEnv } from "@/env";
import { LoginButtons } from "@/components/site/login-buttons";
import { BlockSkeleton, botStartUrl, SiteShell } from "@/components/site/site-shell";
import { CARD_SYSTEMS } from "@/server/cabinet/market-metrics";
import { issuerOptions } from "@/server/cards/issuer";
import { getCatalog } from "@/server/companies/catalog";
import { getCurrentUser } from "@/server/users/auth";
import { telegramLoginClient } from "@/server/users/telegram-login";
import { accepted } from "@/server/offer/consent";
import { toLocale } from "../cabinet/guard";
import { NewForm } from "./new-form";

type Props = PageProps<"/[locale]/new">;

/** Галочка в строках-обещаниях: рисованный SVG, обводка 1.7 (DESIGN.md). */
function PromiseIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="mt-0.5 size-4 flex-none text-ink-faint"
    >
      <path d="m3.5 8.4 3.1 3.1L12.5 5" />
    </svg>
  );
}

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
  const ts = await getTranslations("web.new.steps");
  const user = await getCurrentUser();
  const bot = botStartUrl();
  const to = await getTranslations("web.new.offer");
  // Заголовок врезки берём из общего словаря: второй копии «как это работает» не заводим.
  const offerHref = locale === "ru" ? "/ru/offer" : "/offer";

  if (!user || !user.verifiedAt) {
    return (
      <SiteShell hideComplain>
        <section className="mx-auto flex w-full max-w-md flex-col gap-4 rounded-[10px] border border-line bg-surface p-6">
          <h1 className="text-2xl font-extrabold tracking-[-0.03em]">{t("title")}</h1>
          {/* Логин без причины — стена. Поэтому сначала причина, потом кнопка. */}
          <p className="text-pretty text-ink-soft">{user ? t("verifyLead") : t("loginLead")}</p>
          <ul className="flex flex-col divide-y divide-line border-y border-line text-sm text-ink-soft">
            {[t("promise1"), t("promise2"), t("promise3")].map((line) => (
              <li key={line} className="flex items-start gap-2.5 py-3">
                <PromiseIcon />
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
      <div className="grid w-full gap-8 lg:grid-cols-[minmax(0,640px)_minmax(0,1fr)] lg:gap-12">
        <section className="flex w-full max-w-[640px] flex-col gap-5">
          {/* В Mini App заголовок даёт шапка Telegram, а шаги формы — свои заголовки. */}
          <div className="tma-fallback flex flex-col gap-2">
            <h1 className="h-page">{t("title")}</h1>
            <p className="lead-page">{t("lead")}</p>
          </div>
          {/* На широком экране то же самое стоит во врезке справа. */}
          <ul className="tma-fallback flex flex-col divide-y divide-line border-y border-line text-sm text-ink-soft lg:hidden">
            {[t("promise1"), t("promise2"), t("promise3")].map((line) => (
              <li key={line} className="flex items-start gap-2.5 py-3">
                <PromiseIcon />
                <span className="text-pretty">{line}</span>
              </li>
            ))}
          </ul>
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
            issuers={issuerOptions(catalog.companies).map((c) => ({ slug: c.slug, name: c.name }))}
            cardSystems={[...CARD_SYSTEMS]}
            preset={preset ? { slug: preset.slug, name: preset.name } : null}
            botUrl={bot ?? "https://t.me/"}
            labels={{
              company: t("company"),
              companyPlaceholder: t("companyPlaceholder"),
              companyHint: t("companyHint"),
              companyNotFound: t("companyNotFound"),
              issuer: t("issuer"),
              issuerPlaceholder: t("issuerPlaceholder"),
              issuerHint: t("issuerHint"),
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
                issuer: t("errors.issuer"),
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
              steps: {
                of: ts.raw("of") as string,
                companyTitle: ts("companyTitle"),
                companyLead: ts("companyLead"),
                textTitle: ts("textTitle"),
                textLead: ts("textLead"),
                detailsTitle: ts("detailsTitle"),
                detailsLead: ts("detailsLead"),
                next: ts("next"),
                back: ts("back"),
                popular: ts("popular"),
                change: ts("change"),
                needCompany: ts("needCompany"),
                notInList: ts("notInList"),
                photoAdd: ts("photoAdd"),
                photoAddHint: ts("photoAddHint"),
                photoPreparing: ts("photoPreparing"),
                photoUnreadable: ts("photoUnreadable"),
                photoLater: ts("photoLater"),
                photoLaterHint: ts("photoLaterHint"),
                photoReady: ts.raw("photoReady") as string,
                sendingTitle: ts("sendingTitle"),
                sendingHint: ts("sendingHint"),
                stageText: ts("stageText"),
                stageCompany: ts("stageCompany"),
                stagePhoto: ts("stagePhoto"),
                stagePrivacy: ts("stagePrivacy"),
                stagePublish: ts("stagePublish"),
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

        {/* Врезка «что будет дальше»: путь отзыва после отправки, четыре шага. */}
        <aside className="hidden lg:block">
          <h2 className="border-t-2 border-foreground pt-2.5 text-[17px] font-semibold">
            {t("nextTitle")}
          </h2>
          <ol className="mt-1 flex flex-col divide-y divide-line text-sm text-ink-soft">
            {[t("next1"), t("next2"), t("next3"), t("next4")].map((line, i) => (
              <li key={line} className="flex items-start gap-3 py-3">
                <span
                  aria-hidden
                  className="grid size-6 flex-none place-items-center rounded-full bg-surface-soft text-[12px] font-semibold tabular-nums text-foreground"
                >
                  {i + 1}
                </span>
                <span className="text-pretty">{line}</span>
              </li>
            ))}
          </ol>
        </aside>
      </div>
    </SiteShell>
  );
}
