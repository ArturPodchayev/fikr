import { Suspense } from "react";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BlockSkeleton, SiteShell } from "@/components/site/site-shell";
import { Link, redirect } from "@/i18n/navigation";
import { getCurrentUser } from "@/server/users/auth";
import { currentMyId } from "@/server/users/myid";
import { toLocale } from "../../cabinet/guard";
import { confirmMyId } from "./actions";

type Props = PageProps<"/[locale]/me/myid">;

export default function MyIdPage(props: Props) {
  return (
    <Suspense fallback={<BlockSkeleton lines={4} />}>
      <MyIdFlow {...props} />
    </Suspense>
  );
}

async function MyIdFlow({ params, searchParams }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await connection();
  const user = await getCurrentUser();
  if (!user) return redirect({ href: "/me", locale });
  const t = await getTranslations("web.myid");
  const provider = currentMyId();
  const error = (await searchParams).error;

  return (
    <SiteShell>
      <section className="mx-auto flex w-full max-w-lg flex-col gap-5 rounded-2xl border border-stone-200 bg-white p-6">
        <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>
        {provider.mode === "demo" ? (
          <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm font-medium text-amber-900">
            <span className="mr-2 rounded bg-amber-200 px-1.5 py-0.5 text-xs uppercase">{t("demoBadge")}</span>
            {t("demoNote")}
          </p>
        ) : null}

        {user.trustLevel === "myid" ? (
          <p className="text-emerald-700">{t("already")}</p>
        ) : !provider.available || provider.mode === "live" ? (
          <p className="text-stone-600">{t("soon")}</p>
        ) : (
          <>
            <ol className="flex list-decimal flex-col gap-2 pl-5 text-stone-700">
              <li>{t("step1")}</li>
              <li>{t("step2")}</li>
              <li>{t("step3")}</li>
            </ol>
            {error ? <p className="text-sm text-rose-700">{t("failed")}</p> : null}
            <form action={confirmMyId}>
              <input type="hidden" name="locale" value={locale} />
              <button className="w-full rounded-xl bg-emerald-600 px-4 py-3 font-semibold text-white hover:opacity-90">
                {t("confirmDemo")}
              </button>
            </form>
          </>
        )}
        <Link href="/me" className="text-sm text-stone-500 hover:text-stone-900">
          ← {t("back")}
        </Link>
      </section>
    </SiteShell>
  );
}
