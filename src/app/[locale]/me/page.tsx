import { Suspense } from "react";
import { clientEnv } from "@/env";
import { connection } from "next/server";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { BlockSkeleton, botStartUrl, SiteShell } from "@/components/site/site-shell";
import { AbleLogo } from "@/components/site/able-logo";
import { Star } from "@/components/site/icons";
import { LoginButtons } from "@/components/site/login-buttons";
import { StatusBadge } from "@/components/site/status-badge";
import { TrustBadge } from "@/components/site/trust-badge";
import { LanguageSetting } from "@/components/site/language-setting";
import { safeNextPath } from "@/lib/next-path";
import { Link } from "@/i18n/navigation";
import { getCurrentUser } from "@/server/users/auth";
import { listMyComplaints } from "@/server/users/me";
import { ableConfig } from "@/server/identity/able-id";
import { telegramLoginClient } from "@/server/users/telegram-login";
import { toLocale } from "../cabinet/guard";

type Props = PageProps<"/[locale]/me">;

export default function MePage(props: Props) {
  return (
    <Suspense fallback={<BlockSkeleton lines={5} />}>
      <Me {...props} />
    </Suspense>
  );
}

async function Me({ params, searchParams }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await connection();
  const t = await getTranslations("web.me");
  const user = await getCurrentUser();

  if (!user) {
    const query = await searchParams;
    const login = query.login;
    // Служебные разделы заворачивают сюда вместе с адресом возврата.
    const next = safeNextPath(query.next, "");
    const canLogin = telegramLoginClient() !== null;
    const bot = botStartUrl();
    return (
      <SiteShell>
        <section className="in mx-auto flex w-full max-w-md flex-col gap-4 rounded-[10px] border border-line bg-surface p-6 text-center">
          <h1 className="text-2xl font-extrabold tracking-[-0.03em]">{t("title")}</h1>
          <p className="text-pretty text-ink-soft">{t("loginLead")}</p>
          {login === "failed" ? <p className="text-sm text-danger">{t("loginFailed")}</p> : null}
          <LoginButtons
            locale={locale}
            next={next}
            bot={canLogin ? (clientEnv.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ?? null) : null}
            labels={{
              telegram: t("loginTelegram"),
              openApp: t("loginOpenApp"),
              loginLink: t("loginLink"),
              inAppHint: t("loginInAppHint"),
              soon: t("loginSoon"),
            }}
          />
          {bot ? (
            <a href={bot} className="text-sm font-semibold text-accent hover:underline">
              {t("openBot")}
            </a>
          ) : null}
        </section>
      </SiteShell>
    );
  }

  const complaints = await listMyComplaints(user.id);
  const format = await getFormatter();
  const dateTime = (d: Date) => format.dateTime(d, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.telegramUsername || t("anonymous");

  const resolvedCount = complaints.filter((c) => c.resolution?.resolved).length;
  const answeredCount = complaints.filter((c) => c.firstResponseAt).length;

  return (
    <SiteShell>
      <section className="in flex flex-col gap-4 rounded-[10px] border border-line bg-surface p-4 sm:p-5">
        <div className="flex items-center gap-3.5">
          <span
            aria-hidden
            className="grid size-12 flex-none place-items-center rounded-full bg-avatar text-lg font-semibold text-foreground"
          >
            {name.charAt(0).toUpperCase()}
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <h1 className="truncate text-xl font-extrabold tracking-[-0.02em] sm:text-2xl">{name}</h1>
            <div className="flex min-w-0 items-center gap-2 text-sm text-ink-soft">
              {user.telegramUsername ? <span className="truncate">@{user.telegramUsername}</span> : null}
              <TrustBadge level={user.trustLevel} />
            </div>
          </div>
        </div>
        {ableConfig() && user.trustLevel !== "able" ? (
          <Link
            href="/me/able"
            className="pr flex h-11 items-center justify-center gap-2.5 rounded-[10px] border border-line-strong bg-surface px-4 text-sm font-semibold"
          >
            {t("ableButton")}
            <AbleLogo className="h-[15px]" />
          </Link>
        ) : null}
      </section>

      {complaints.length > 0 ? (
        <dl className="grid grid-cols-3 gap-2">
          {[
            { label: t("statComplaints"), value: complaints.length, accent: false },
            { label: t("statResolved"), value: resolvedCount, accent: true },
            { label: t("statAnswered"), value: answeredCount, accent: false },
          ].map((s) => (
            <div key={s.label} className="flex flex-col-reverse rounded-[10px] border border-line bg-surface p-3.5">
              <dt className="mt-1 text-xs text-ink-soft">{s.label}</dt>
              <dd
                className={`text-[26px] font-semibold leading-none tabular-nums tracking-[-0.03em] ${s.accent ? "text-ok" : ""}`}
              >
                {s.value}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}

      <section className="flex flex-col gap-3">
        <h2 className="border-t-2 border-foreground pt-2.5 text-[17px] font-semibold">
          {t("complaintsTitle", { count: complaints.length })}
        </h2>
        {complaints.length === 0 ? (
          <div className="flex flex-col items-start gap-4 rounded-[10px] border border-line bg-surface p-5">
            <p className="text-sm text-ink-soft">{t("empty")}</p>
            <Link
              href="/new"
              className="pr flex h-11 items-center justify-center rounded-[10px] bg-primary px-5 text-sm font-semibold text-primary-ink"
            >
              {t("emptyCta")}
            </Link>
          </div>
        ) : (
          complaints.map((c) => (
            <article key={c.id} className="flex flex-col gap-3 rounded-[10px] border border-line bg-surface p-4 sm:p-5">
              <div className="flex flex-wrap items-center gap-2 text-sm text-ink-faint">
                <Link href={`/c/${c.number}`} className="font-semibold text-foreground hover:text-accent">
                  #{c.number}
                </Link>
                <span>·</span>
                <Link href={`/company/${c.companySlug}`} className="hover:text-foreground">
                  {c.companyName}
                </Link>
                <span>·</span>
                <time dateTime={c.createdAt.toISOString()}>{dateTime(c.createdAt)}</time>
                <StatusBadge status={c.status} />
              </div>
              {/* Трекер как у посылки: отправлен → ответ → подтверждено (существующие статусы). */}
              <div>
                <div className="grid grid-cols-3 gap-1" aria-hidden>
                  <span className="h-1 rounded-full bg-ok" />
                  <span className={`h-1 rounded-full ${c.firstResponseAt ? "bg-ok" : "bg-line"}`} />
                  <span className={`h-1 rounded-full ${c.resolution ? "bg-ok" : "bg-line"}`} />
                </div>
                <p className="mt-1.5 text-[13px] font-semibold text-ink-soft">
                  {c.resolution ? t("trackDone") : c.firstResponseAt ? t("trackConfirm") : t("waiting")}
                </p>
              </div>
              <p className="line-clamp-3 whitespace-pre-line border-l-2 border-line-strong pl-3 text-ink-soft">
                {c.title ?? c.body}
              </p>
              {c.messages.map((m) => (
                <div
                  key={m.id}
                  className={
                    m.authorType === "company"
                      ? "rounded-[10px] border border-line bg-surface-soft p-3"
                      : "rounded-[10px] border border-line bg-surface p-3"
                  }
                >
                  <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-ink-faint">
                    <span className="font-medium text-ink-soft">
                      {m.authorType === "company" ? c.companyName : t("you")}
                    </span>
                    {m.visibility === "private" ? <span>· {t("private")}</span> : null}
                    <time dateTime={m.createdAt.toISOString()}>· {dateTime(m.createdAt)}</time>
                  </div>
                  <p className="whitespace-pre-line text-sm text-foreground">{m.body}</p>
                </div>
              ))}
              {c.resolution ? (
                <p
                  className={
                    c.resolution.resolved
                      ? "flex items-center gap-2 text-sm font-semibold text-ok"
                      : "flex items-center gap-2 text-sm font-semibold text-danger"
                  }
                >
                  {c.resolution.resolved ? t("resolved") : t("notResolved")}
                  {c.resolution.rating ? (
                    <span className="flex gap-0.5" aria-hidden>
                      {Array.from({ length: c.resolution.rating }, (_, i) => (
                        <Star key={i} filled className="size-3.5" />
                      ))}
                    </span>
                  ) : null}
                </p>
              ) : c.firstResponseAt ? (
                <p className="text-sm text-ink-faint">{t("answerInBot")}</p>
              ) : null}
            </article>
          ))
        )}
      </section>

      <LanguageSetting locale={locale} label={t("language")} />

      <form action="/api/auth/logout" method="post" className="flex justify-center pb-2">
        <input type="hidden" name="locale" value={locale} />
        <button className="pr px-4 py-2 text-sm font-semibold text-ink-soft hover:text-foreground hover:underline">
          {t("logout")}
        </button>
      </form>
    </SiteShell>
  );
}
