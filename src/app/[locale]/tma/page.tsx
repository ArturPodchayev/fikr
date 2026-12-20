import { setRequestLocale } from "next-intl/server";
import type { Locale } from "next-intl";
import { TmaLogin } from "./tma-login";

/** Точка входа Mini App: автологин по initData и переход в /tma/home. */
export default async function TmaPage({ params }: PageProps<"/[locale]/tma">) {
  setRequestLocale((await params).locale as Locale);
  return <TmaLogin />;
}
