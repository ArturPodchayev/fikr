import { Suspense, type CSSProperties } from "react";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BrandLogo } from "@/components/brand-logo";
import { LanguageSwitcher } from "@/components/language-switcher";
import { LoginForm } from "@/components/cabinet/login-form";
import { safeNextPath } from "@/lib/next-path";
import { Link, redirect } from "@/i18n/navigation";
import { getCurrentMember } from "@/server/cabinet/auth";
import { toLocale } from "../guard";

type Props = PageProps<"/[locale]/cabinet/login">;

export default function LoginPage(props: Props) {
  return (
    <div className="cab flex min-h-dvh flex-1 flex-col bg-background text-foreground">
      <Suspense>
        <Login {...props} />
      </Suspense>
    </div>
  );
}

/** Что пошло не так при старом личном входе: приезжает из /api/auth/telegram/callback. */
const NOTICES = ["failed", "notfound", "unavailable", "expired"] as const;
type Notice = (typeof NOTICES)[number];
const NOTICE_KEY: Record<Notice, "failed" | "notFound" | "unavailable" | "expired"> = {
  failed: "failed",
  notfound: "notFound",
  unavailable: "unavailable",
  expired: "expired",
};

async function Login({ params, searchParams }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await connection();
  const query = await searchParams;
  // Куда вернуть после входа: страница, с которой человека сюда завернули.
  const next = safeNextPath(query.next, "");
  if (await getCurrentMember()) redirect({ href: next || "/cabinet", locale });

  const raw = Array.isArray(query.login) ? query.login[0] : query.login;
  const notice = (NOTICES as readonly string[]).includes(raw ?? "") ? (raw as Notice) : null;

  const t = await getTranslations("cabinet.login");
  const tc = await getTranslations("common");
  const points = [t("point1"), t("point2"), t("point3")];

  return (
    <div className="mx-auto grid w-full max-w-6xl flex-1 gap-8 px-4 py-6 lg:grid-cols-[1.1fr_1fr] lg:items-center lg:gap-14 lg:px-8 lg:py-10">
      {/* Слева — что это за кабинет. На телефоне сначала форма, рассказ ниже. */}
      <section className="rz order-2 flex flex-col gap-6 lg:order-1">
        <Link href="/" className="hidden text-2xl lg:inline-flex">
          <BrandLogo />
        </Link>
        <div className="flex flex-col gap-3">
          <h2 className="text-[28px] font-semibold leading-[1.1] tracking-[-0.03em] lg:text-[40px]">
            {t("asideTitle")}
          </h2>
          <p className="max-w-lg text-[15px] leading-relaxed text-ink-soft">{t("asideLead")}</p>
        </div>
        <ul className="flex flex-col gap-2.5">
          {points.map((point, i) => (
            <li
              key={i}
              style={{ "--i": i + 1 } as CSSProperties}
              className="rz flex items-start gap-3 text-[15px] leading-snug"
            >
              <span
                aria-hidden
                className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-brand-soft text-accent"
              >
                <svg viewBox="0 0 16 16" className="size-3" fill="none" stroke="currentColor" strokeWidth={2.2}>
                  <path d="M3.5 8.5l3 3 6-7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
              {point}
            </li>
          ))}
        </ul>
        <Preview />
      </section>

      <section className="order-1 flex flex-col gap-4 lg:order-2">
        <div className="flex items-center justify-between lg:justify-end">
          <Link href="/" className="text-xl lg:hidden">
            <BrandLogo />
          </Link>
          <LanguageSwitcher label={tc("switchLanguage")} />
        </div>
        <div className="rz flex w-full flex-col gap-6 rounded-[16px] border border-line bg-surface p-6 shadow-raised sm:p-8">
          <div className="flex flex-col gap-2">
            <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.03em]">{t("title")}</h1>
            <p className="text-sm leading-relaxed text-ink-soft">{t("lead")}</p>
          </div>

          {notice ? (
            <p role="alert" className="rounded-[10px] bg-danger-soft px-4 py-3 text-sm font-semibold text-danger">
              {t(NOTICE_KEY[notice])}
            </p>
          ) : null}

          {/* Один аккаунт на компанию: логин <slug>@cabinet.fikr.uz и пароль. */}
          <LoginForm next={next} />

          <p className="border-t border-line pt-4 text-xs leading-relaxed text-ink-faint">
            {t("asideNote")}
          </p>
        </div>
      </section>
    </div>
  );
}

/**
 * Набросок обзора кабинета: те же плитки, столбики и очередь, но без чисел —
 * это иллюстрация, а не данные, и цифры на ней читались бы как настоящие.
 */
function Preview() {
  const bars = [38, 52, 44, 70, 58, 82, 64, 90];
  return (
    <div
      aria-hidden
      className="rz hidden flex-col gap-3 rounded-[16px] border border-line bg-surface p-4 lg:flex"
      style={{ "--i": 4 } as CSSProperties}
    >
      <div className="grid grid-cols-3 gap-2.5">
        {["bg-ok", "bg-brand", "bg-warn"].map((dot, i) => (
          <div key={i} className="flex flex-col gap-2 rounded-[10px] border border-line bg-background/40 p-3">
            <span className="h-2 w-16 rounded-full bg-line-strong" />
            <span className="h-5 w-12 rounded-md bg-surface-soft" />
            <span className="flex items-center gap-1.5">
              <span className={`size-1.5 rounded-full ${dot}`} />
              <span className="h-1.5 w-14 rounded-full bg-line" />
            </span>
          </div>
        ))}
      </div>
      <div className="flex h-24 items-end gap-2 rounded-[10px] border border-line bg-background/40 p-3">
        {bars.map((h, i) => (
          <span key={i} className="flex h-full flex-1 items-end gap-0.5">
            <span
              className="grow-y block flex-1 rounded-[3px] bg-brand"
              style={{ height: `${h}%`, "--i": i } as CSSProperties}
            />
            <span
              className="grow-y block flex-1 rounded-[3px] bg-line-strong"
              style={{ height: `${Math.max(20, h - 18)}%`, "--i": i } as CSSProperties}
            />
          </span>
        ))}
      </div>
      <div className="flex flex-col divide-y divide-line rounded-[10px] border border-line bg-background/40 px-3">
        {["bg-danger", "bg-warn", "bg-ok"].map((dot, i) => (
          <div key={i} className="flex items-center gap-3 py-2.5">
            <span className={`size-2 rounded-full ${dot}`} />
            <span className="h-2 flex-1 rounded-full bg-line" />
            <span className="h-2 w-10 rounded-full bg-surface-soft" />
          </div>
        ))}
      </div>
    </div>
  );
}
