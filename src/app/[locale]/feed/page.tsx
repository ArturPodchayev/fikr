import { Suspense } from "react";
import { requestNow } from "@/server/public/time";
import type { Locale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Chip } from "@/components/site/chip";
import { ComplaintCard } from "@/components/site/complaint-card";
import { LiveRefresh } from "@/components/site/live";
import { BlockSkeleton, SiteShell } from "@/components/site/site-shell";
import { Link } from "@/i18n/navigation";
import {
  feedFilterCounts,
  listPublicComplaints,
  parseFeedFilter,
  type FeedFilter,
} from "@/server/public/complaints";

const PER_PAGE = 20;

export default async function FeedPage({ params, searchParams }: PageProps<"/[locale]/feed">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const t = await getTranslations("web.feed");

  return (
    <SiteShell>
      <LiveRefresh />
      <header className="flex flex-col gap-1">
        <h1 className="h-page">{t("title")}</h1>
        <p className="lead-page">{t("lead")}</p>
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

/** Адрес страницы ленты: фильтр и номер страницы в одном месте. */
function feedHref(filter: FeedFilter, page: number): string {
  const q = new URLSearchParams();
  if (filter !== "all") q.set("filter", filter);
  if (page > 1) q.set("page", String(page));
  const s = q.toString();
  return s ? `/feed?${s}` : "/feed";
}

async function FeedList({ searchParams }: { searchParams: PageProps<"/[locale]/feed">["searchParams"] }) {
  const sp = await searchParams;
  const page = parsePage(sp.page);
  const filter = parseFeedFilter(sp.filter);
  const now = await requestNow();
  const [{ items, hasNext }, counts, t] = await Promise.all([
    listPublicComplaints({ page, perPage: PER_PAGE, filter }),
    feedFilterCounts(),
    getTranslations("web.feed"),
  ]);

  const chips = [
    { key: "all", label: t("filterAll") },
    { key: "waiting", label: t("filterWaiting") },
    { key: "answered", label: t("filterAnswered") },
    { key: "resolved", label: t("filterResolved") },
  ] as const;

  return (
    <div className="flex flex-col gap-4">
      {/* Фильтры в одну строку; на узком экране строка прокручивается, не переносится. */}
      <nav
        aria-label={t("filterLabel")}
        className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {chips.map((chip) => (
          <Chip
            key={chip.key}
            href={feedHref(chip.key, 1)}
            active={filter === chip.key}
            count={counts[chip.key]}
          >
            {chip.label}
          </Chip>
        ))}
      </nav>

      {items.length ? (
        <>
          {/* Заголовок текущей выборки: он же недостающая ступень после h1. */}
          <h2 className="sr-only">{chips.find((c) => c.key === filter)?.label}</h2>
          <div className="flex flex-col border-t-2 border-foreground">
            {items.map((c, i) => (
              <ComplaintCard key={c.number} complaint={c} now={now} index={i} />
            ))}
          </div>
          {page > 1 || hasNext ? (
            <nav className="mt-2 flex items-center justify-between gap-3">
              {page > 1 ? (
                <Link
                  href={feedHref(filter, page - 1)}
                  className="pr inline-flex h-11 items-center rounded-full border border-line-strong bg-surface px-5 text-sm font-semibold"
                >
                  ← {t("prev")}
                </Link>
              ) : (
                <span />
              )}
              <span className="text-sm tabular-nums text-ink-faint">{t("page", { n: page })}</span>
              {hasNext ? (
                <Link
                  href={feedHref(filter, page + 1)}
                  className="pr inline-flex h-11 items-center rounded-full border border-line-strong bg-surface px-5 text-sm font-semibold"
                >
                  {t("next")} →
                </Link>
              ) : (
                <span />
              )}
            </nav>
          ) : null}
        </>
      ) : (
        <div className="flex flex-col items-start gap-3 border-t-2 border-foreground pt-4">
          <p className="text-ink-soft">{filter === "all" ? t("empty") : t("filterEmpty")}</p>
          {filter === "all" ? null : (
            <Link
              href="/feed"
              className="text-sm font-semibold text-accent underline-offset-4 hover:underline"
            >
              {t("filterReset")}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
