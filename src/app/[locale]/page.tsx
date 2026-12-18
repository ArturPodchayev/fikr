import type { Locale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LanguageSwitcher } from "@/components/language-switcher";
import { clientEnv } from "@/env";

const POINTS = ["public", "timer", "rating"] as const;

export default async function Home({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const t = await getTranslations("landing");
  const tc = await getTranslations("common");

  const bot = clientEnv.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME;
  const botUrl = bot ? `https://t.me/${bot}?start=landing` : null;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-12 px-6 py-16">
      <header className="flex items-center justify-between">
        <span className="text-xl font-bold tracking-tight">
          fikr<span className="text-brand">.uz</span>
        </span>
        <div className="flex items-center gap-3">
          <span className="rounded-full bg-brand/10 px-3 py-1 text-xs font-medium text-brand">
            {tc("beta")}
          </span>
          <LanguageSwitcher label={tc("switchLanguage")} />
        </div>
      </header>

      <section className="flex flex-col gap-5">
        <h1 className="text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
          {t("title")}
        </h1>
        <p className="max-w-xl text-lg text-stone-600">{t("lead")}</p>
        {botUrl ? (
          <a
            href={botUrl}
            className="w-fit rounded-xl bg-brand px-6 py-3 font-semibold text-white transition hover:opacity-90"
          >
            {t("cta")}
          </a>
        ) : null}
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        {POINTS.map((key) => (
          <div
            key={key}
            className="rounded-2xl border border-stone-200 bg-white p-5"
          >
            <h2 className="mb-2 font-semibold">{t(`points.${key}.title`)}</h2>
            <p className="text-sm text-stone-600">{t(`points.${key}.text`)}</p>
          </div>
        ))}
      </section>

      <footer className="mt-auto text-sm text-stone-500">{tc("footer")}</footer>
    </main>
  );
}
