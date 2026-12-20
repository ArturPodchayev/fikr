import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AbleLogo } from "@/components/site/able-logo";
import { BlockSkeleton, SiteShell } from "@/components/site/site-shell";
import { Link, redirect } from "@/i18n/navigation";
import { ableConfig } from "@/server/identity/able-id";
import { getCurrentUser } from "@/server/users/auth";
import { toLocale } from "../../cabinet/guard";
import { AbleForm } from "./able-form";

type Props = PageProps<"/[locale]/me/able">;

export default function AblePage(props: Props) {
  return (
    <Suspense fallback={<BlockSkeleton lines={4} />}>
      <AbleFlow {...props} />
    </Suspense>
  );
}

async function AbleFlow({ params }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await connection();
  if (!ableConfig()) notFound();
  const user = await getCurrentUser();
  if (!user) return redirect({ href: "/me", locale });
  const t = await getTranslations("web.able");

  return (
    <SiteShell hideComplain>
      <section className="rz mx-auto flex w-full max-w-md flex-col gap-5 rounded-xl border border-line bg-surface p-5 sm:p-6">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-extrabold tracking-[-0.03em]">{t("title")}</h1>
            <AbleLogo className="h-[18px]" />
          </div>
          <p className="text-ink-soft">{t("lead")}</p>
        </div>
        {user.trustLevel === "able" ? (
          <p className="font-semibold text-accent">{t("already")}</p>
        ) : (
          <AbleForm locale={locale} />
        )}
        <Link href="/me" className="inline-flex items-center gap-1.5 text-sm text-ink-faint hover:text-foreground">
          <svg viewBox="0 0 24 24" aria-hidden className="size-4 flex-none" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 6 8 12l6 6" />
          </svg>
          {t("back")}
        </Link>
      </section>
    </SiteShell>
  );
}
