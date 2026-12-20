import type { Metadata } from "next";
import localFont from "next/font/local";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { routing } from "@/i18n/routing";
import { THEME_SCRIPT } from "@/lib/theme";
import { TMA_THEME_SCRIPT } from "@/components/site/tma-theme";
import "../globals.css";

const onest = localFont({
  variable: "--font-onest",
  src: "../../fonts/onest-var.ttf",
  weight: "400 800",
});

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: LayoutProps<"/[locale]">): Promise<Metadata> {
  const { locale: raw } = await params;
  const locale = hasLocale(routing.locales, raw) ? raw : routing.defaultLocale;
  const t = await getTranslations({ locale, namespace: "meta" });
  const title = t("title");
  const description = t("description");
  return {
    metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "https://fikr-mu.vercel.app"),
    title,
    description,
    openGraph: { siteName: "fikrhaq", title, description, type: "website" },
  };
}

export default async function LocaleLayout({
  children,
  params,
}: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  return (
    <html lang={locale} className={`${onest.variable} h-full antialiased`}>
      <head>
        {/*
         * Тема кабинета до гидрации: иначе при загрузке мигает чужая.
         * Класс js включает скрытие .rv до появления в экране; без JS всё видно сразу.
         * В Mini App поверх неё — схема и цвета Telegram.
         */}
        <script
          dangerouslySetInnerHTML={{
            __html: `document.documentElement.classList.add("js");${THEME_SCRIPT}${TMA_THEME_SCRIPT}`,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col">
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}
