import { clientEnv } from "@/env";

// Временная главная для этапа 0. В этапе 1 заменяется полноценной главной с i18n (uz/ru).
const POINTS = [
  {
    title: "Ochiq shikoyat",
    text: "Shikoyatingiz darhol e'lon qilinadi — kompaniya uni e'tiborsiz qoldira olmaydi.",
  },
  {
    title: "Javob taymeri",
    text: "Har bir shikoyat ostida: qancha vaqt o'tdi va kompaniya javob berdimi.",
  },
  {
    title: "Halol reyting",
    text: "Reyting shikoyatlar soniga emas, hal qilinganlar ulushi va javob tezligiga qarab hisoblanadi.",
  },
];

export default function Home() {
  const bot = clientEnv.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME;
  const botUrl = bot ? `https://t.me/${bot}?start=landing` : null;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-12 px-6 py-16">
      <header className="flex items-center justify-between">
        <span className="text-xl font-bold tracking-tight">
          fikr<span className="text-brand">.uz</span>
        </span>
        <span className="rounded-full bg-brand/10 px-3 py-1 text-xs font-medium text-brand">
          beta
        </span>
      </header>

      <section className="flex flex-col gap-5">
        <h1 className="text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
          Kompaniya muammoingizni hal qildimi?
        </h1>
        <p className="max-w-xl text-lg text-stone-600">
          Bank, to&apos;lov tizimi yoki operator haqida shikoyat qoldiring —
          matn yoki ovoz bilan. Biz kompaniya javob berishini va muammoni hal
          qilishini ochiq kuzatamiz.
        </p>
        {botUrl ? (
          <a
            href={botUrl}
            className="w-fit rounded-xl bg-brand px-6 py-3 font-semibold text-white transition hover:opacity-90"
          >
            Telegram orqali shikoyat qoldirish
          </a>
        ) : null}
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        {POINTS.map((p) => (
          <div
            key={p.title}
            className="rounded-2xl border border-stone-200 bg-white p-5"
          >
            <h2 className="mb-2 font-semibold">{p.title}</h2>
            <p className="text-sm text-stone-600">{p.text}</p>
          </div>
        ))}
      </section>

      <footer className="mt-auto text-sm text-stone-500">
        Mustaqil platforma. Независимая площадка жалоб и отзывов.
      </footer>
    </main>
  );
}
