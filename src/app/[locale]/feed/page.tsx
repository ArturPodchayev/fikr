import { Suspense } from "react";
import { requestNow } from "@/server/public/time";
import type { Locale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ComplaintCard } from "@/components/site/complaint-card";
import { BlockSkeleton, SiteShell } from "@/components/site/site-shell";
import { Link } from "@/i18n/navigation";
import { listPublicComplaints } from "@/server/public/complaints";

const PER_PAGE = 20;

export default async function FeedPage({ params, searchParams }: PageProps<"/[locale]/feed">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const t = await getTranslations("web.feed");

  return (
    <SiteShell>
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
        <p className="text-stone-600">{t("lead")}</p>
      </header>
      <Suspense fallback={<BlockSkeleton lines={5} />}>
        <FeedList searchParams={searchParams} />
      </Suspense>
    </SiteShell>
  );
}

function parsePage(value: string | string[] | undefined): number {
  const n = Number(Array.isArray(value) ? value[0] : value);
  return Number.isSafeInteger(n) && n > 0 ? n : 1;
}

async function FeedList({ searchParams }: { searchParams: PageProps<"/[locale]/feed">["searchParams"] }) {
  const page = parsePage((await searchParams).page);
  const now = await requestNow();
  const { items, hasNext } = await listPublicComplaints({ page, perPage: PER_PAGE });
  const t = await getTranslations("web.feed");

  if (!items.length && page === 1) {
    return (
      <p className="rounded-2xl border border-dashed border-stone-300 p-8 text-center text-stone-500">
        {t("empty")}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {items.map((c, i) => (
        <ComplaintCard key={c.number} complaint={c} now={now} index={i} />
      ))}
      <nav className="mt-2 flex items-center justify-between text-sm font-medium">
        {page > 1 ? (
          <Link href={page === 2 ? "/feed" : `/feed?page=${page - 1}`} className="text-brand hover:underline">
            ← {t("prev")}
          </Link>
        ) : (
          <span />
        )}
        <span className="text-stone-400">{t("page", { n: page })}</span>
        {hasNext ? (
          <Link href={`/feed?page=${page + 1}`} className="text-brand hover:underline">
            {t("next")} →
          </Link>
        ) : (
          <span />
        )}
      </nav>
    </div>
  );
}
