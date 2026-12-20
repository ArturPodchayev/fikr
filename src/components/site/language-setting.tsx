import { setLanguage } from "@/app/[locale]/me/lang-action";

/**
 * Настройка языка в Mini App и на сайте: выбор сохраняется в профиле, поэтому
 * бот после этого тоже отвечает на нём. Формы, а не ссылки, — чтобы работало
 * во встроенном браузере Telegram без клиентского JS.
 */
export function LanguageSetting({ locale, label }: { locale: "uz" | "ru"; label: string }) {
  return (
    <section className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface p-4 sm:p-5">
      <h2 className="text-sm font-bold">{label}</h2>
      <div className="flex gap-1.5 rounded-full bg-surface-soft p-1">
        {(
          [
            { lang: "uz", title: "O'zbekcha" },
            { lang: "ru", title: "Русский" },
          ] as const
        ).map((o) => (
          <form key={o.lang} action={setLanguage}>
            <input type="hidden" name="lang" value={o.lang} />
            <button
              type="submit"
              aria-current={locale === o.lang ? "true" : undefined}
              className={`pr rounded-full px-3.5 py-1.5 text-sm font-semibold ${
                locale === o.lang ? "bg-primary text-primary-ink" : "text-ink-soft"
              }`}
            >
              {o.title}
            </button>
          </form>
        ))}
      </div>
    </section>
  );
}
