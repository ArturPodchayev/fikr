import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { routing } from "@/i18n/routing";
import { currentMediaViewer } from "@/server/admin/access";
import {
  answeredNegativeShare,
  DEFAULT_PERIOD,
  negativeShare,
  SEGMENT_PERIODS,
  SEGMENTS,
  type Period,
  type Segment,
} from "@/server/cabinet/market-metrics";
import { getMediaView } from "@/server/media/market";
import { csvFileName, CSV_SEPARATOR, toCsv, type CsvValue } from "@/server/media/csv";

/**
 * Выгрузка медиа-среза в CSV: рейтинг сегмента, темы недели и алерты — тремя
 * блоками в одном файле, на языке страницы. Текстов отзывов в выгрузке нет,
 * как и на самой странице.
 */

function pick<T extends string>(value: string | null, allowed: readonly T[]): T | null {
  return value && (allowed as readonly string[]).includes(value) ? (value as T) : null;
}

/** Доли пишем числом 0–100 с одним знаком: в Excel это сразу проценты, без формул. */
const pct = (value: number | null): CsvValue =>
  value === null ? null : Math.round(value * 1000) / 10;

export async function GET(request: Request, ctx: RouteContext<"/[locale]/media/export">): Promise<Response> {
  await connection();
  const raw = (await ctx.params).locale;
  const locale = routing.locales.includes(raw as never) ? (raw as "uz" | "ru") : routing.defaultLocale;
  const t = await getTranslations({ locale, namespace: "media" });

  if (!(await currentMediaViewer())) {
    return new Response(t("csv.denied"), {
      status: 403,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }

  const url = new URL(request.url);
  const segment: Segment = pick(url.searchParams.get("seg"), SEGMENTS) ?? "retail";
  const period: Period =
    pick(url.searchParams.get("period"), SEGMENT_PERIODS[segment]) ?? DEFAULT_PERIOD[segment];

  const view = await getMediaView(segment, period);
  const tm = await getTranslations({ locale, namespace: "cabinet.market" });
  const tc = await getTranslations({ locale, namespace: "cabinet.market.cat" });

  // Три блока, у каждого своя шапка: одна общая шапка на все три врала бы —
  // «отзывов» у темы недели и у компании значат разное.
  const body: CsvValue[][] = [];
  const block = (title: string, header: string) => {
    if (body.length) body.push([]);
    body.push([title]);
    body.push(header.split(CSV_SEPARATOR));
  };

  block(t("csv.rating"), t("csv.ratingHead"));
  for (const [i, bank] of view.banks.entries()) {
    body.push([
      i + 1,
      bank.bankName,
      bank.reviews,
      bank.avgRating === null ? null : Math.round(bank.avgRating * 100) / 100,
      pct(negativeShare(bank)),
      pct(answeredNegativeShare(bank)),
      bank.negativesGp,
      bank.answeredNegativesGp,
    ]);
  }

  block(t("csv.topics"), t("csv.topicsHead"));
  for (const topic of view.topics) {
    body.push([tc(topic.category), topic.count, topic.prev, pct(topic.share)]);
  }

  block(t("csv.alerts"), t("csv.alertsHead"));
  for (const alert of view.alerts) {
    const spike = alert.kind === "negative_spike";
    body.push([
      alert.bankName,
      alert.week,
      spike ? t("csv.spike") : t("csv.wave"),
      spike ? pct(alert.value) : alert.value,
      spike ? pct(alert.usual) : Math.round(alert.usual),
    ]);
  }

  const span =
    view.dateFrom && view.dateTo ? `${view.dateFrom} — ${view.dateTo}` : tm(`periodRange.${period}`);
  // Подпись об источнике идёт последней строкой: файл без неё можно процитировать
  // как «данные fikrhaq», а это отзывы чужих площадок.
  body.push([]);
  body.push([tm(`source.${segment}`, { n: view.totalReviews, period: span })]);

  const name = csvFileName([segment, period, view.dateTo]);
  return new Response(toCsv([t("csv.file"), tm(`segments.${segment}`), span], body), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${name}"`,
      "cache-control": "no-store",
    },
  });
}
