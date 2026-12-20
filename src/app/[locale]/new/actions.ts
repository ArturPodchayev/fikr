"use server";

import { getTranslations } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { track } from "@/server/analytics";
import { runAfterResponse } from "@/server/background";
import type { MissingPart } from "@/server/ai/complaint-kind";
import { getCatalog } from "@/server/companies/catalog";
import { resolveCard } from "@/server/cards/issuer";
import { analyzeComplaint, submitComplaint } from "@/server/complaints/intake";
import type { StoredFile } from "@/server/complaints/create";
import { prepareWebPhoto } from "@/server/complaints/web-photo";
import { requestPhotoLater } from "@/server/complaints/later-photo";
import { analyzeBudgetSpent, recentWebAnalyses } from "@/server/complaints/web-limits";
import { acceptOfferForUser, accepted } from "@/server/offer/consent";
import { currentWebUser } from "@/server/users/web-user";
import { toLocale } from "../cabinet/guard";
import { MAX_FIELD_LENGTH, MAX_TEXT_LENGTH, MIN_TEXT_LENGTH, type NewComplaintState } from "./fields";
import { photoError } from "./photo";

/**
 * Отправка отзыва с сайта и из Mini App. Тонкий слой: проверка входа и полей,
 * а правила приёма — общий сервис src/server/complaints/intake.ts, тот же,
 * что у бота. Второй реализации нет.
 */

function field(form: FormData, name: string, max = MAX_FIELD_LENGTH): string {
  return String(form.get(name) ?? "")
    .trim()
    .slice(0, max);
}

export async function submitReviewAction(
  _prev: NewComplaintState,
  form: FormData,
): Promise<NewComplaintState> {
  const locale = toLocale(form.get("locale"));
  const text = field(form, "text", MAX_TEXT_LENGTH + 1);
  const companySlug = field(form, "companySlug", 80);
  const companyQuery = field(form, "companyQuery");
  const issuerSlug = field(form, "issuerSlug", 80);
  const when = field(form, "when");
  const ask = field(form, "ask", 500);
  const askedMissing = String(form.get("askedMissing") ?? "")
    .split(",")
    .filter(Boolean) as MissingPart[];
  const kept: NewComplaintState = { text, companySlug, companyQuery, issuerSlug, when, ask, askedMissing };

  // Справочник и словарь не зависят от пользователя — грузим одновременно со входом.
  const [user, catalog, t] = await Promise.all([
    currentWebUser(field(form, "initData", 4000)),
    getCatalog(),
    getTranslations({ locale, namespace: "web.new" }),
  ]);
  if (!user?.verifiedAt) return { ...kept, error: "unauthorized" };
  // Первый отзыв — только с принятой офертой: храним факт, время и редакцию.
  const offerOk = accepted(user.offerVersion);
  if (!offerOk && form.get("offer") !== "on") return { ...kept, error: "offer" };
  if (text.length < MIN_TEXT_LENGTH) return { ...kept, error: "short" };
  if (text.length > MAX_TEXT_LENGTH) return { ...kept, error: "long" };

  // Скриншот проверяем до разбора текста: файл не подошёл — не тратим LLM.
  const upload = form.get("photo");
  const photo = upload instanceof File && upload.size > 0 ? upload : null;
  const photoBad = photoError(photo);
  if (photoBad) return { ...kept, error: photoBad };

  // «Когда» дописываем в текст отзыва: арбитр увидит его как часть рассказа,
  // а датой свободные слова («вчера», «с утра») мы не притворяемся.
  const fullText = when ? `${text}\n\n${t("whenPrefix")}: ${when}` : text;

  const chosen = companySlug ? catalog.companies.find((c) => c.slug === companySlug) : undefined;

  // Бюджет LLM на человека — как у бота; исчерпан, работаем на эвристиках.
  const useLlm = !analyzeBudgetSpent(await recentWebAnalyses(user.id));
  const analyzed = await analyzeComplaint({
    text: fullText,
    catalog,
    useLlm,
    companySlug: chosen?.slug ?? null,
    companyPickedByUser: Boolean(chosen),
    ask: ask || null,
    incidentDate: null,
    askedMissing,
  });
  // Аналитика — после ответа: человек не ждёт отправки события.
  runAfterResponse("complaint_classified", () =>
    track({
      name: "complaint_classified",
      userId: user.id,
      source: "web",
      props: { company: analyzed.companySlug, topic: analyzed.classification.topicSlug, llm: useLlm },
    }),
  );

  if (analyzed.decision.status === "blocked") return { ...kept, blocked: analyzed.decision.reason };
  if (analyzed.decision.status === "need") {
    return {
      ...kept,
      need: analyzed.decision.missing,
      askedMissing: [...askedMissing, analyzed.decision.missing],
    };
  }

  const company = chosen ?? catalog.companies.find((c) => c.slug === analyzed.companySlug);
  if (!company) {
    return {
      ...kept,
      error: "company",
      candidates: analyzed.candidateSlugs
        .map((slug) => catalog.companies.find((c) => c.slug === slug))
        .filter((c) => c !== undefined)
        .map((c) => ({ slug: c.slug, name: c.name })),
    };
  }

  // Отзыв про карту ложится на банк-эмитент: выбрана система без банка — спросим банк.
  const card = resolveCard(company.slug, issuerSlug, fullText, catalog.companies);
  if (card.status === "need_issuer") {
    return { ...kept, companySlug: company.slug, companyQuery: company.name, error: "issuer" };
  }
  const target = catalog.companies.find((c) => c.slug === card.companySlug) ?? company;

  // Картинку читаем и закрашиваем только когда отзыв точно публикуется:
  // на уточняющем вопросе файл остаётся в поле формы и придёт со следующей отправкой.
  const photos: StoredFile[] = [];
  if (photo) {
    const prepared = await prepareWebPhoto({
      userId: user.id,
      name: photo.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-60) || "photo.jpg",
      bytes: new Uint8Array(await photo.arrayBuffer()),
      mimeType: photo.type as "image/jpeg" | "image/png" | "image/webp",
      useLlm,
    });
    if (prepared.status === "rejected") return { ...kept, error: "photo_rejected" };
    if (prepared.status === "failed") return { ...kept, error: "photo_failed" };
    photos.push(prepared.file);
  }

  const topic = catalog.topics.find((t) => t.slug === analyzed.classification.topicSlug);
  const result = await submitComplaint({
    authorId: user.id,
    companyId: target.id,
    cardSystem: card.status === "card" ? card.system : null,
    topicId: topic?.id ?? null,
    lang: locale,
    source: "web",
    rawText: fullText,
    classification: analyzed.classification,
    ask: ask || null,
    companyChosen: true,
    photos,
  });

  if (result.status === "limit") {
    return { ...kept, error: result.window === "day" ? "limit_day" : "limit_hour" };
  }
  if (result.status === "blocked") return { ...kept, blocked: result.reason };
  if (result.status === "need") {
    return { ...kept, need: result.missing, askedMissing: [...askedMissing, result.missing] };
  }

  // Акцепт записываем только когда отзыв принят: иначе согласие без отзыва.
  if (!offerOk) await acceptOfferForUser(user.id, "web");

  // Mini App на iPhone: скриншот придёт в чат бота и прикрепится к этому отзыву.
  if (!photo && form.get("photoLater") === "1" && user.telegramId) {
    const asked = await requestPhotoLater({
      complaintId: result.complaint.id,
      number: result.complaint.number,
      telegramId: user.telegramId,
      lang: locale,
    }).catch((error: unknown) => {
      console.error("[new] photo later request failed", error);
      return false;
    });
    if (asked) return redirect({ href: `/c/${result.complaint.number}?photo=chat`, locale });
  }
  return redirect({ href: `/c/${result.complaint.number}`, locale });
}
