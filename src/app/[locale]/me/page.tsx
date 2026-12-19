import { Suspense } from "react";
import { connection } from "next/server";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { BlockSkeleton, botStartUrl, SiteShell } from "@/components/site/site-shell";
import { StatusBadge } from "@/components/site/status-badge";
import { TrustBadge } from "@/components/site/trust-badge";
import { Link } from "@/i18n/navigation";
import { getCurrentUser } from "@/server/users/auth";
import { listMyComplaints } from "@/server/users/me";
import { ableConfig } from "@/server/identity/able-id";
import { currentMyId } from "@/server/users/myid";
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
    const login = (await searchParams).login;
    const canLogin = telegramLoginClient() !== null;
    const bot = botStartUrl();
    return (
      <SiteShell>
        <section className="in mx-auto flex w-full max-w-md flex-col gap-4 rounded-3xl bg-surface p-6 text-center">
          <h1 className="text-2xl font-extrabold tracking-[-0.03em]">{t("title")}</h1>
          <p className="text-pretty text-ink-soft">{t("loginLead")}</p>
          {login === "failed" ? <p className="text-sm text-rose-700">{t("loginFailed")}</p> : null}
          {canLogin ? (
            <a
              href={`/api/auth/telegram/start?locale=${locale}`}
              className="pr rounded-full bg-[#2AABEE] px-4 py-3 font-bold text-white"
            >
              {t("loginTelegram")}
            </a>
          ) : (
            <p className="text-sm text-stone-500">{t("loginSoon")}</p>
          )}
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
  const myidDone = (await searchParams).myid === "done";
  const format = await getFormatter();
  const dateTime = (d: Date) => format.dateTime(d, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.telegramUsername || t("anonymous");

  const resolvedCount = complaints.filter((c) => c.resolution?.resolved).length;
  const answeredCount = complaints.filter((c) => c.firstResponseAt).length;

  return (
    <SiteShell>
      <section className="in flex flex-wrap items-center gap-4 rounded-3xl bg-surface p-4 sm:p-5">
        <span
          aria-hidden
          className="grid size-12 flex-none place-items-center rounded-full bg-surface-soft text-lg font-extrabold"
        >
          {name.charAt(0).toUpperCase()}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h1 className="truncate text-xl font-extrabold tracking-[-0.02em] sm:text-2xl">{name}</h1>
          <div className="flex flex-wrap items-center gap-2 text-sm text-stone-500">
            {user.telegramUsername ? <span>@{user.telegramUsername}</span> : null}
            <TrustBadge level={user.trustLevel} demo={user.trustDemo} />
            {user.trustLevel === "telegram" ? <span>{t("trustTelegramOnly")}</span> : null}
          </div>
        </div>
        {ableConfig() ? (
          user.trustLevel !== "able" ? (
            <Link href="/me/able" className="pr rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-ink">
              {t("ableButton")}
            </Link>
          ) : null
        ) : user.trustLevel !== "myid" && currentMyId().available ? (
          <Link href="/me/myid" className="pr rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-ink">
            {t("myidButton")}
            {currentMyId().mode === "demo" ? ` · ${t("demo")}` : ""}
          </Link>
        ) : null}
        <form action="/api/auth/logout" method="post">
          <input type="hidden" name="locale" value={locale} />
          <button className="pr glass rounded-full px-4 py-2 text-sm font-semibold">
            {t("logout")}
          </button>
        </form>
      </section>

      {myidDone ? (
        <p className="rounded-2xl bg-brand-soft p-3 text-sm text-accent">{t("myidDone")}</p>
      ) : null}

      <dl className="in in-d1 grid grid-cols-3 gap-2">
        {[
          { label: t("statComplaints"), value: complaints.length, accent: false },
          { label: t("statResolved"), value: resolvedCount, accent: true },
          { label: t("statAnswered"), value: answeredCount, accent: false },
        ].map((s) => (
          <div key={s.label} className="flex flex-col-reverse rounded-[20px] bg-surface p-3.5">
            <dt className="mt-1 text-xs text-ink-soft">{s.label}</dt>
            <dd
              className={`text-[26px] font-extrabold leading-none tabular-nums tracking-[-0.03em] ${s.accent ? "text-accent" : ""}`}
            >
              {s.value}
            </dd>
          </div>
        ))}
      </dl>

      <section className="flex flex-col gap-3">
        <h2 className="text-[22px] font-extrabold tracking-[-0.03em]">{t("complaintsTitle", { count: complaints.length })}</h2>
        {complaints.length === 0 ? (
          <p className="rounded-3xl border border-dashed border-stone-300 p-5 text-sm text-ink-soft">{t("empty")}</p>
        ) : (
          complaints.map((c) => (
            <article key={c.id} className="flex flex-col gap-3 rounded-3xl bg-surface p-4 sm:p-5">
              <div className="flex flex-wrap items-center gap-2 text-sm text-stone-500">
                <Link href={`/c/${c.number}`} className="font-semibold text-stone-900 hover:text-accent">
                  #{c.number}
                </Link>
                <span>·</span>
                <Link href={`/company/${c.companySlug}`} className="hover:text-stone-900">
                  {c.companyName}
                </Link>
                <span>·</span>
                <time dateTime={c.createdAt.toISOString()}>{dateTime(c.createdAt)}</time>
                <StatusBadge status={c.status} />
              </div>
              {/* Трекер как у посылки: отправлен → ответ → подтверждено (существующие статусы). */}
              <div>
                <div className="grid grid-cols-3 gap-1" aria-hidden>
                  <span className="h-1 rounded-full bg-accent" />
                  <span className={`h-1 rounded-full ${c.firstResponseAt ? "bg-accent" : "bg-white/15"}`} />
                  <span className={`h-1 rounded-full ${c.resolution ? "bg-accent" : "bg-white/15"}`} />
                </div>
                <p className="mt-1.5 text-xs font-semibold text-ink-soft">
                  {c.resolution ? t("trackDone") : c.firstResponseAt ? t("trackConfirm") : t("waiting")}
                </p>
              </div>
              <p className="line-clamp-3 whitespace-pre-line text-stone-800">{c.title ?? c.body}</p>
              {c.messages.map((m) => (
                <div
                  key={m.id}
                  className={
                    m.authorType === "company"
                      ? "rounded-2xl bg-surface-soft p-3"
                      : "rounded-2xl bg-danger-soft p-3"
                  }
                >
                  <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-stone-500">
                    <span className="font-medium text-stone-700">
                      {m.authorType === "company" ? c.companyName : t("you")}
                    </span>
                    {m.visibility === "private" ? <span>· {t("private")}</span> : null}
                    <time dateTime={m.createdAt.toISOString()}>· {dateTime(m.createdAt)}</time>
                  </div>
                  <p className="whitespace-pre-line text-sm text-stone-800">{m.body}</p>
                </div>
              ))}
              {c.resolution ? (
                <p className={c.resolution.resolved ? "text-sm font-bold text-ok" : "text-sm font-bold text-danger"}>
                  {c.resolution.resolved ? t("resolved") : t("notResolved")}
                  {c.resolution.rating ? ` · ${"★".repeat(c.resolution.rating)}` : ""}
                </p>
              ) : c.firstResponseAt ? (
                <p className="text-sm text-stone-500">{t("answerInBot")}</p>
              ) : null}
            </article>
          ))
        )}
      </section>
    </SiteShell>
  );
}
