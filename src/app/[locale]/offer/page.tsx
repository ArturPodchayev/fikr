import { Suspense } from "react";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BlockSkeleton, SiteShell } from "@/components/site/site-shell";
import { Link } from "@/i18n/navigation";
import {
  isAudience,
  isOfferLang,
  loadOffer,
  offerPdfPath,
  OFFER_AUDIENCES,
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
                    ? "pr inline-flex h-11 items-center rounded-full bg-foreground px-4 text-sm font-semibold text-background"
                    : "pr inline-flex h-11 items-center rounded-full border border-line-strong bg-surface px-4 text-sm font-semibold text-ink-soft hover:text-foreground"
                }
              >
                {t(`tab.${value}`)}
              </Link>
            ))}
          </div>
          <h1 className="h-page">{doc.title}</h1>
          {doc.lead.map((line) => (
            <p key={line} className="lead-page">
              {line}
            </p>
          ))}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <a
              href={offerPdfPath(audience, lang)}
              target="_blank"
              rel="noopener noreferrer"
              className="pr font-semibold text-accent hover:underline"
            >
              {t("pdf")}
            </a>
            {lang === "en" ? (
              <Link href={href({ lang: locale as OfferLang })} className="pr font-semibold text-ink-soft underline hover:text-foreground">
                {t("backToLocale")}
              </Link>
            ) : (
              <Link href={href({ lang: "en" })} className="pr font-semibold text-ink-soft underline hover:text-foreground">
                {t("english")}
              </Link>
            )}
          </div>
        </header>

        <nav aria-label={t("contents")} className="rv rounded-[10px] border border-line bg-surface p-5">
          <h2 className="text-sm font-semibold tracking-[-0.02em]">{t("contents")}</h2>
          <ol className="mt-1 flex flex-col text-sm">
            {doc.sections.map((section) => (
              <li key={section.id}>
                <a
                  href={`#${section.id}`}
                  className="pr flex min-h-11 items-center text-ink-soft hover:text-accent hover:underline"
                >
                  {section.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        {doc.sections.map((section) => (
          <section key={section.id} id={section.id} className="rv flex scroll-mt-24 flex-col gap-3">
            <h2 className="border-t-2 border-foreground pt-2.5 text-[17px] font-semibold">{section.title}</h2>
            {section.blocks.map((block, i) =>
              block.kind === "list" ? (
                <ul key={i} className="flex max-w-[72ch] list-disc flex-col gap-1.5 pl-5 text-ink-soft">
                  {block.items.map((item) => (
                    <li key={item} className="leading-relaxed">
                      {item}
                    </li>
                  ))}
                </ul>
              ) : (
                <p key={i} className="max-w-[72ch] leading-relaxed text-ink-soft">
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
