import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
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
import { csvFileName, toCsv, type CsvValue } from "@/server/media/csv";

/**
 * Выгрузка медиа-среза в CSV: рейтинг сегмента, ответы на негатив и темы
 * недели — тремя блоками в одном файле. Текстов отзывов в выгрузке нет,
 * как и на самой странице.
 */

function pick<T extends string>(value: string | null, allowed: readonly T[]): T | null {
  return value && (allowed as readonly string[]).includes(value) ? (value as T) : null;
}

/** Доли пишем числом 0–100 с одним знаком: в Excel это сразу проценты, без формул. */
const pct = (value: number | null): CsvValue =>
  value === null ? null : Math.round(value * 1000) / 10;

export async function GET(request: Request): Promise<Response> {
  await connection();
  if (!(await currentMediaViewer())) {
    return new Response("Нет доступа", { status: 403, headers: { "content-type": "text/plain; charset=utf-8" } });
  }

  const url = new URL(request.url);
  const segment: Segment = pick(url.searchParams.get("seg"), SEGMENTS) ?? "retail";
  const period: Period =
    pick(url.searchParams.get("period"), SEGMENT_PERIODS[segment]) ?? DEFAULT_PERIOD[segment];

  const view = await getMediaView(segment, period);
  const t = await getTranslations({ locale: "ru", namespace: "cabinet.market" });
  const tc = await getTranslations({ locale: "ru", namespace: "cabinet.market.cat" });

  // Три блока, у каждого своя шапка: одна общая шапка на все три врала бы —
  // «отзывов» у темы недели и у компании значат разное.
  const body: CsvValue[][] = [];
  const block = (title: string, header: string[]) => {
    if (body.length) body.push([]);
    body.push([title]);
    body.push(header);
  };

  block("Рейтинг сегмента", [
    "место",
    "компания",
    "отзывов",
    "оценка",
    "негатив, %",
    "ответов на негатив, %",
    "негатив в Google Play",
    "ответов в Google Play",
  ]);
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

  block("Темы недели", ["тема", "негативных за неделю", "неделей раньше", "доля негатива недели, %"]);
  for (const topic of view.topics) {
    body.push([tc(topic.category), topic.count, topic.prev, pct(topic.share)]);
  }

  block("Алерты", ["компания", "неделя", "что", "значение", "обычный уровень"]);
  for (const alert of view.alerts) {
    const spike = alert.kind === "negative_spike";
    body.push([
      alert.bankName,
      alert.week,
      spike ? "всплеск негатива, %" : "волна оценок 5, штук",
      spike ? pct(alert.value) : alert.value,
      spike ? pct(alert.usual) : Math.round(alert.usual),
    ]);
  }

  // Подпись об источнике идёт последней строкой: файл без неё можно процитировать
  // как «данные fikrhaq», а это отзывы чужих площадок.
  body.push([]);
  body.push([
    t(`source.${segment}`, {
      n: view.totalReviews,
      period: view.dateFrom && view.dateTo ? `${view.dateFrom} — ${view.dateTo}` : t(`periodRange.${period}`),
    }),
  ]);

  const span =
    view.dateFrom && view.dateTo ? `${view.dateFrom} — ${view.dateTo}` : t(`periodRange.${period}`);
  const name = csvFileName([segment, period, view.dateTo]);
  return new Response(toCsv(["fikrhaq · срез рынка", t(`segments.${segment}`), span], body), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${name}"`,
      "cache-control": "no-store",
    },
  });
}
