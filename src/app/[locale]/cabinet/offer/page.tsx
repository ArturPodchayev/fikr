import { Suspense } from "react";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BrandLogo } from "@/components/brand-logo";
import { Link, redirect } from "@/i18n/navigation";
import { getCurrentMember } from "@/server/cabinet/auth";
import { cabinetOfferAccepted } from "@/server/offer/consent";
import { offerPdfPath, OFFER_VERSION, type OfferLang } from "@/server/offer/document";
import { toLocale } from "../guard";
import { acceptOfferAction } from "./actions";

export default function CabinetOfferPage(props: PageProps<"/[locale]/cabinet/offer">) {
  return (
    <div className="cab flex min-h-dvh flex-1 items-center justify-center bg-background px-4 py-12 text-foreground">
      <Suspense>
        <CabinetOffer {...props} />
      </Suspense>
    </div>
  );
}

/**
 * Первый вход компании: кабинет не открывается, пока сотрудник не принял
 * оферту для юридических лиц. Храним кто, когда и какую редакцию принял,
 * поэтому при выпуске новой редакции экран показывается снова.
 */
async function CabinetOffer({ params, searchParams }: PageProps<"/[locale]/cabinet/offer">) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await connection();
  const member = await getCurrentMember();
  if (!member) return redirect({ href: "/cabinet/login", locale });
  if (cabinetOfferAccepted(member)) return redirect({ href: "/cabinet", locale });

  const query = await searchParams;
  const failed = Boolean(Array.isArray(query.error) ? query.error[0] : query.error);
  const t = await getTranslations("cabinet.offer");
  // Версия — дата: показываем её как дату, а не ISO-строкой.
  const version = OFFER_VERSION.split("-").reverse().join(".");
  const again = Boolean(member.offerVersion);

  return (
    <div className="flex w-full max-w-md flex-col gap-5 rounded-[10px] border border-line bg-surface p-6">
      <div className="flex flex-col gap-2">
        <Link href="/" className="text-lg">
          <BrandLogo />
        </Link>
        <h1 className="text-xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-ink-soft">{t(again ? "leadAgain" : "lead", { company: member.companyName })}</p>
      </div>

      <div className="flex flex-col gap-1 rounded-[10px] bg-surface-soft p-4 text-sm">
        <Link href="/offer?for=companies" target="_blank" className="pr font-semibold text-accent hover:underline">
          {t("read")}
        </Link>
        <a
          href={offerPdfPath("companies", locale as OfferLang)}
          target="_blank"
          rel="noopener noreferrer"
          className="pr font-semibold text-ink-soft hover:text-foreground"
        >
          {t("pdf")}
        </a>
        <span className="text-xs text-ink-faint">{t("version", { version })}</span>
      </div>

      <form action={acceptOfferAction} className="flex flex-col gap-4">
        <input type="hidden" name="locale" value={locale} />
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            name="accept"
            className="mt-0.5 size-5 shrink-0 accent-[var(--brand)]"
            aria-describedby={failed ? "offer-error" : undefined}
          />
          <span className="leading-snug">{t("checkbox")}</span>
        </label>
        {failed ? (
          <p id="offer-error" className="text-sm text-danger">
            {t("required")}
          </p>
        ) : null}
        <button
          type="submit"
          className="pr inline-flex h-11 items-center justify-center rounded-[10px] bg-primary px-6 text-base font-semibold text-primary-ink"
        >
          {t("submit")}
        </button>
      </form>

      {member.email ? <p className="text-xs text-ink-faint">{t("who", { email: member.email })}</p> : null}
    </div>
  );
}
