import { Suspense } from "react";
import { connection } from "next/server";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { BusinessForm } from "@/components/site/business-form";
import { HeatPreview, MarketPreview, QueuePreview } from "@/components/site/business-preview";
import { BlockSkeleton, botStartUrl, SiteShell } from "@/components/site/site-shell";
import { Link } from "@/i18n/navigation";
import { countCompanies } from "@/server/business/counters";
import { requestsEnabled } from "@/server/business/requests";
import { getPlatformStats } from "@/server/public/platform";
import { toLocale } from "../cabinet/guard";

type Props = PageProps<"/[locale]/business">;

export async function generateMetadata({ params }: Props) {
  const t = await getTranslations({ locale: toLocale((await params).locale), namespace: "web.business" });
  return { title: `${t("navLink")} — fikrhaq`, description: t("lead") };
}

export default function BusinessPage(props: Props) {
  return (
    <Suspense fallback={<BlockSkeleton lines={5} />}>
      <Business {...props} />
    </Suspense>
  );
}

/**
 * Лендинг для компаний: зачем подключать кабинет и как получить доступ.
 * Цифры в блоке «прямо сейчас» — те же, что на /stats, без демо-данных.
 */
async function Business({ params }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await connection();

  const [stats, companies, t, format] = await Promise.all([
    getPlatformStats(),
    countCompanies(),
    getTranslations("web.business"),
    getFormatter(),
  ]);
  const bot = botStartUrl();
  const open = requestsEnabled();
  const n = (value: number) => format.number(value);

  const proof: { value: string; label: string }[] = [
    { value: n(companies), label: t("proofCompanies") },
    { value: n(stats.complaints), label: t("proofReviews") },
    { value: n(stats.answered), label: t("proofAnswered") },
  ];

  const blocks = [
    { title: t("q1Title"), lead: t("q1Lead"), preview: <QueuePreview label={t("sample")} /> },
    {
      title: t("q2Title"),
      lead: t("q2Lead"),
      preview: <MarketPreview label={t("sample")} you={t("you")} market={t("market")} />,
    },
    { title: t("q3Title"), lead: t("q3Lead"), preview: <HeatPreview label={t("sample")} /> },
  ];

  return (
    <SiteShell>
      <section className="flex max-w-3xl flex-col gap-4">
        <h1 className="text-balance text-[2.125rem] font-extrabold leading-[1.04] tracking-[-0.035em] sm:text-5xl">
          {t("title")}
        </h1>
        <p className="max-w-[54ch] text-pretty text-base leading-relaxed text-ink-soft sm:text-[17px]">{t("lead")}</p>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <a
            href="#request"
            className="pr inline-flex h-[52px] items-center rounded-full bg-primary px-6 text-base font-extrabold text-primary-ink"
          >
            {t("cta")}
          </a>
          <Link href="/cabinet/login" className="font-bold text-accent underline-offset-4 hover:underline">
            {t("login")}
          </Link>
        </div>
        <p className="text-sm text-ink-soft">{t("ctaHint")}</p>
      </section>

      <section className="flex max-w-3xl flex-col">
        <h2 className="border-t-2 border-foreground pt-2.5 text-xl font-extrabold tracking-[-0.025em]">
          {t("proofTitle")}
        </h2>
        <dl className="mt-3 grid grid-cols-3 gap-x-4">
          {proof.map((tile) => (
            <div key={tile.label} className="flex min-w-0 flex-col-reverse gap-1">
              <dt className="text-[13px] leading-snug text-ink-soft sm:text-[15px]">{tile.label}</dt>
              <dd className="text-[28px] font-extrabold leading-none tracking-[-0.03em] sm:text-4xl">
                {tile.value}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 border-t border-line pt-2.5 text-[13px] text-ink-faint">{t("proofNote")}</p>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-2xl font-extrabold tracking-[-0.025em]">{t("whatTitle")}</h2>
        <div className="grid gap-8 md:grid-cols-3 md:gap-6">
          {blocks.map((block, i) => (
            <article
              key={block.title}
              style={{ "--i": i } as React.CSSProperties}
              className="flex flex-col gap-3 border-t-2 border-foreground pt-4"
            >
              {block.preview}
              <h3 className="text-[17px] font-bold tracking-[-0.02em]">{block.title}</h3>
              <p className="text-sm leading-relaxed text-ink-soft">{block.lead}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-2xl bg-surface p-5 sm:p-6">
        <h2 className="text-[22px] font-extrabold tracking-[-0.03em]">{t("priceTitle")}</h2>
        <p className="text-lg font-bold">{t("priceFree")}</p>
        <p className="text-ink-soft">{t("pricePaid")}</p>
        <p className="text-sm text-ink-faint">{t("priceFreeNote")}</p>
        <Link href="/offer?for=companies" className="w-fit font-bold text-accent hover:underline">
          {t("priceOffer")}
        </Link>
      </section>

      <section id="request" className="rv flex scroll-mt-24 flex-col gap-4 md:flex-row md:gap-10">
        <div className="flex max-w-sm flex-col gap-2 md:flex-1">
          <h2 className="text-[22px] font-extrabold tracking-[-0.03em]">{t("formTitle")}</h2>
          <p className="text-pretty text-ink-soft">{t("formLead")}</p>
        </div>
        <div className="flex flex-col gap-3 rounded-2xl bg-surface p-5 sm:p-6 md:flex-1">
          {open ? (
            <BusinessForm botUrl={bot} />
          ) : (
            <>
              <p className="text-pretty text-ink-soft">{t("closed")}</p>
              {bot ? (
                <a href={bot} className="pr w-fit rounded-full bg-primary px-5 py-2.5 font-bold text-primary-ink">
                  {t("formBot")}
                </a>
              ) : null}
            </>
          )}
        </div>
      </section>
    </SiteShell>
  );
}
