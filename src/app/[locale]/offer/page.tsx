import { Suspense } from "react";
import { connection } from "next/server";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { BlockSkeleton, SiteShell } from "@/components/site/site-shell";
import { Link } from "@/i18n/navigation";
import {
  isAudience,
  isOfferLang,
  loadOffer,
  offerPdfPath,
  OFFER_AUDIENCES,
  OFFER_VERSION,
  type OfferAudience,
  type OfferLang,
} from "@/server/offer";
import { toLocale } from "../cabinet/guard";

type Props = PageProps<"/[locale]/offer">;

export default function OfferPage(props: Props) {
  return (
    <Suspense fallback={<BlockSkeleton lines={6} />}>
      <Offer {...props} />
    </Suspense>
  );
}

/**
 * Публичная оферта: утверждённый текст из content/offer, две вкладки —
 * для пользователей и для компаний. Язык по локали сайта, английский —
 * отдельной ссылкой. Рядом лежит PDF той же редакции.
 */
async function Offer({ params, searchParams }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await connection();
  const query = await searchParams;

  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const forQuery = one(query.for);
  const langQuery = one(query.lang);
  const audience: OfferAudience = isAudience(forQuery) ? forQuery : "users";
  const lang: OfferLang = isOfferLang(langQuery) ? langQuery : (locale as OfferLang);

  const t = await getTranslations("web.offer");
  const format = await getFormatter();
  // Версия хранится как дата ISO — показываем её словами, а не 2026-12-20.
  const version = format.dateTime(new Date(`${OFFER_VERSION}T00:00:00Z`), {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const doc = await loadOffer(audience, lang);
  const href = (next: { for?: OfferAudience; lang?: OfferLang }) => {
    const params = new URLSearchParams();
    const who = next.for ?? audience;
    if (who !== "users") params.set("for", who);
    const to = next.lang ?? lang;
    if (to !== locale) params.set("lang", to);
    const search = params.toString();
    return `/offer${search ? `?${search}` : ""}`;
  };

  return (
    <SiteShell>
      <article className="mx-auto flex w-full max-w-3xl flex-col gap-6">
        <header className="rz flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            {OFFER_AUDIENCES.map((value) => (
              <Link
                key={value}
                href={href({ for: value })}
                aria-current={value === audience ? "page" : undefined}
                className={
                  value === audience
                    ? "pr rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-ink"
                    : "pr rounded-full border border-line bg-surface px-4 py-2 text-sm font-semibold text-ink-soft hover:text-foreground"
                }
              >
                {t(`tab.${value}`)}
              </Link>
            ))}
          </div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{doc.title}</h1>
          {doc.lead.map((line) => (
            <p key={line} className="text-pretty text-ink-soft">
              {line}
            </p>
          ))}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <a
              href={offerPdfPath(audience, lang)}
              target="_blank"
              rel="noopener noreferrer"
              className="pr font-bold text-brand hover:underline"
            >
              {t("pdf")}
            </a>
            {lang === "en" ? (
              <Link href={href({ lang: locale as OfferLang })} className="pr font-semibold text-ink-soft hover:text-foreground">
                {t("backToLocale")}
              </Link>
            ) : (
              <Link href={href({ lang: "en" })} className="pr font-semibold text-ink-soft hover:text-foreground">
                {t("english")}
              </Link>
            )}
            <span className="text-ink-faint">{t("version", { version })}</span>
          </div>
        </header>

        <nav aria-label={t("contents")} className="rv rounded-3xl bg-surface-soft p-5">
          <h2 className="text-sm font-extrabold tracking-[-0.02em]">{t("contents")}</h2>
          <ol className="mt-2 flex flex-col gap-1 text-sm">
            {doc.sections.map((section) => (
              <li key={section.id}>
                <a href={`#${section.id}`} className="pr text-ink-soft hover:text-brand hover:underline">
                  {section.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        {doc.sections.map((section) => (
          <section key={section.id} id={section.id} className="rv flex scroll-mt-24 flex-col gap-3">
            <h2 className="text-lg font-extrabold tracking-[-0.02em]">{section.title}</h2>
            {section.blocks.map((block, i) =>
              block.kind === "list" ? (
                <ul key={i} className="flex list-disc flex-col gap-1.5 pl-5 text-ink-soft">
                  {block.items.map((item) => (
                    <li key={item} className="leading-relaxed">
                      {item}
                    </li>
                  ))}
                </ul>
              ) : (
                <p key={i} className="leading-relaxed text-ink-soft">
                  {block.text}
                </p>
              ),
            )}
          </section>
        ))}
      </article>
    </SiteShell>
  );
}
