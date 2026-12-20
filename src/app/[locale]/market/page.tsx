import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import type { Locale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CabinetSkeleton } from "@/components/cabinet/shell";
import { NewsroomDashboard } from "@/components/cabinet/newsroom-dashboard";

/**
 * /market — тот же обзор всего рынка, что у редакции kun.uz в кабинете, но
 * открытый всем без входа: рейтинг, кто молчит, темы, всплески, цитаты.
 */

export async function generateMetadata({ params }: PageProps<"/[locale]/market">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as Locale, namespace: "newsroom" });
  return { title: `${t("title")} — fikrhaq` };
}

export default function MarketPage(props: PageProps<"/[locale]/market">) {
  return (
    <Suspense fallback={<CabinetSkeleton />}>
      <Market {...props} />
    </Suspense>
  );
}

async function Market({ params, searchParams }: PageProps<"/[locale]/market">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  await connection();
  return <NewsroomDashboard member={null} query={await searchParams} locale={locale} />;
}
