import { Suspense } from "react";
import type { Metadata } from "next";
import type { Locale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import QRCode from "qrcode";
import { BrandLogo } from "@/components/brand-logo";
import { PulseClock, PulseEvents, PulseGrid, PulseIncoming, PulseNumbers } from "@/components/pulse/pulse-board";
import { LiveRefresh } from "@/components/site/live";
import { MaskWords } from "@/components/site/mask-words";
import { botStartUrl } from "@/components/site/site-shell";
import { Link } from "@/i18n/navigation";
import { groupDigits } from "@/lib/group-digits";
import { getPulse } from "@/server/public/pulse";
import { pulseState } from "@/server/public/pulse-state";
import { requestNow } from "@/server/public/time";

/*
 * «Пульс рынка» — экран для проектора: все банки одной живой сеткой.
 * Тёмный всегда (класс dark на обёртке), обновляется раз в 5 с.
 * Только боевые данные, демо не показывается нигде (см. server/public/pulse.ts).
 */

/** Как часто экран перезапрашивает данные: новый отзыв из бота виден через пару секунд. */
const PULSE_REFRESH_MS = 5_000;

export async function generateMetadata({ params }: PageProps<"/[locale]/pulse">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as Locale, namespace: "web.pulse" });
  return { title: `${t("title")} — fikrhaq`, description: t("lead") };
}

export default async function PulsePage({ params }: PageProps<"/[locale]/pulse">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const t = await getTranslations("web.pulse");

  return (
    <div className="dark pulse relative isolate flex min-h-dvh flex-1 flex-col overflow-hidden bg-background text-foreground">
      {/* Фон: два медленно плывущих пятна света — только transform. */}
      <span aria-hidden className="pulse-orb pulse-orb-a" />
      <span aria-hidden className="pulse-orb pulse-orb-b" />

      <header className="relative flex items-center justify-between gap-4 px-6 pt-5 lg:px-10">
        <div className="flex items-center gap-4">
          <Link href="/" aria-label="fikrhaq" className="text-[26px] leading-none">
            <BrandLogo />
          </Link>
          <span className="hidden h-6 w-px bg-line-strong sm:block" />
          <span className="hidden text-[15px] font-semibold text-ink-soft sm:inline">{t("title")}</span>
        </div>
        <div className="flex items-center gap-5 text-[15px] font-semibold">
          <span className="flex items-center gap-2 text-danger">
            <span aria-hidden className="pulse-livedot" />
            {t("live")}
          </span>
          <Suspense fallback={null}>
            <Clock />
          </Suspense>
        </div>
      </header>

      <Suspense fallback={<PulseSkeleton />}>
        <PulseBody title={t("headline")} />
      </Suspense>
    </div>
  );
}

async function Clock() {
  const now = await requestNow();
  const t = await getTranslations("web.pulse");
  return (
    <span className="text-ink-soft">
      {t("tashkent")} <PulseClock now={now} />
    </span>
  );
}

async function PulseBody({ title }: { title: string }) {
  const now = await requestNow();
  const [pulse, t] = await Promise.all([getPulse(), getTranslations("web.pulse")]);
  const silentBanks = pulse.banks.filter((b) => pulseState(b, now) === "silent").length;
  const bot = botStartUrl();
  const qr = bot
    ? await QRCode.toString(bot, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#111113", light: "#ffffff" } })
    : null;

  return (
    <main className="relative flex flex-1 flex-col gap-5 px-6 pb-6 pt-4 lg:px-10 lg:pb-6">
      <LiveRefresh every={PULSE_REFRESH_MS} />
      <PulseIncoming events={pulse.events} />

      <section className="flex flex-col gap-3">
        <h1 className="text-balance text-[26px] font-extrabold leading-[1.1] tracking-[-0.03em] lg:text-[30px]">
          <MaskWords text={title} />
        </h1>
        <PulseNumbers
          analyzed={pulse.analyzed}
          ours={pulse.ours}
          waiting={pulse.waiting}
          answered={pulse.answered}
          resolved={pulse.resolved}
          silentBanks={silentBanks}
        />
      </section>

      <div className="grid flex-1 gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className="flex min-w-0 flex-col gap-3">
          <PulseGrid banks={pulse.banks} now={now} />
          <ul className="flex flex-wrap gap-x-6 gap-y-2 text-[13px] text-ink-soft">
            {(["silent", "waiting", "answered", "quiet"] as const).map((s) => (
              <li key={s} data-state={s} className="pulse-legend flex items-center gap-2">
                <span aria-hidden className="pulse-dot" />
                {t(`legend.${s}`)}
              </li>
            ))}
            <li className="flex items-center gap-2">
              <span aria-hidden className="pulse-legend-heat" />
              {t("legend.heat")}
            </li>
          </ul>
        </section>

        <aside className="flex min-w-0 flex-col gap-4">
          <section className="flex flex-col rounded-2xl border border-line bg-surface/70 p-5">
            <h2 className="mb-1 flex items-center gap-2 text-[17px] font-semibold">
              <span aria-hidden className="pulse-livedot" />
              {t("eventsTitle")}
            </h2>
            <PulseEvents events={pulse.events} now={now} />
          </section>

          {bot && qr ? (
            <a
              href={bot}
              className="flex items-center gap-5 rounded-2xl border border-line bg-surface/70 p-5"
            >
              <span
                aria-hidden
                className="block size-[112px] flex-none rounded-xl bg-white p-2.5 [&>svg]:h-full [&>svg]:w-full"
                dangerouslySetInnerHTML={{ __html: qr }}
              />
              <span className="flex flex-col gap-1.5">
                <span className="text-[17px] font-semibold leading-snug">{t("qrTitle")}</span>
                <span className="text-[14px] leading-snug text-ink-soft">{t("qrHint")}</span>
              </span>
            </a>
          ) : null}
          <p className="text-[12px] leading-snug text-ink-faint">
            {t("sourceNote", { n: groupDigits(pulse.analyzed - pulse.ours) })}
          </p>
        </aside>
      </div>
    </main>
  );
}

function PulseSkeleton() {
  return (
    <main className="flex flex-1 flex-col gap-6 px-6 pt-6 lg:px-10" aria-busy>
      <div className="h-24 w-full max-w-xl rounded-2xl bg-surface" />
      <div className="pulse-grid">
        {Array.from({ length: 35 }, (_, i) => (
          <span key={i} className="h-[112px] rounded-2xl bg-surface" />
        ))}
      </div>
    </main>
  );
}
