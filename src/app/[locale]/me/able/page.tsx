import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";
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
    <SiteShell>
      <section className="mx-auto flex w-full max-w-lg flex-col gap-5 rounded-2xl border border-line bg-surface p-6 shadow-card">
        <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>
        <p className="text-pretty text-ink-soft">{t("lead")}</p>
        <p className="rounded-xl bg-brand-soft p-3 text-sm text-brand-strong">{t("privacy")}</p>
        {user.trustLevel === "able" ? (
          <p className="font-medium text-brand-strong">{t("already")}</p>
        ) : (
          <AbleForm locale={locale} />
        )}
        <Link href="/me" className="text-sm text-stone-500 hover:text-stone-900">
          ← {t("back")}
        </Link>
      </section>
    </SiteShell>
  );
}
