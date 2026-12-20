import "server-only";
import { botLog } from "../errors";
import { track } from "@/server/analytics";

import { extractWhenAsk } from "@/server/ai/clarify-answer";
import { type Refusal } from "@/server/ai/complaint-kind";
import { isCardSystem, issuerOptions, resolveCard } from "@/server/cards/issuer";
import { getCatalog, searchCompanies, type Catalog } from "@/server/companies/catalog";
import { companyPopularity } from "@/server/companies/popularity";
import { analyzeComplaint, submitComplaint, type IntakeDecision } from "@/server/complaints/intake";
import { countRecentComplaints } from "@/server/complaints/queries";
import { attachLaterPhoto, openComplaintKeyboard, pendingPhotoFor } from "@/server/complaints/later-photo";
import { complaintLimitHit, takeLlmBudget } from "../limits";
import { similarStats, worthShowing, type SimilarStats } from "@/server/complaints/similar";
import { getSpeechToText } from "@/server/stt";
import { KOTIB_MAX_BYTES, KOTIB_MAX_SECONDS } from "@/server/stt/kotib";
import { sttKeyterms } from "@/server/stt/keyterms";
import { buildVoiceIndex, fixTranscript } from "@/server/stt/transcript";
import { maskPii } from "@/server/moderation/pii";
import { canReadScreenshots } from "@/server/ai/screenshot";
import { hasFacts, piiRects, readEvidence, type EvidenceFacts } from "@/server/ai/evidence";
import { redactImage } from "@/server/images/redact";
import { complaintUrl, offerUrl } from "@/lib/urls";
import { accepted, acceptOfferForUser } from "@/server/offer/consent";
import { OFFER_VERSION } from "@/server/offer/document";
import { formatDuration } from "../i18n";
import { escapeHtml, renderDraftCard } from "../card";
import { DRAFT_TTL_MS, emptyDraft, type BotContext, type Draft } from "../context";
import { runInBackground } from "../background";
import { downloadTelegramFile, storeComplaintFile } from "../files";
import {
  companyPicker,
  issuerPicker,
  confirmKeyboard,
  mainMenu,
  publishedKeyboard,
  resumeKeyboard,
  startTopicKeyboard,
  topicPicker,
  transcriptKeyboard,
} from "../keyboards";
import { showTyping, Status } from "../status";
import { adoptTextLang } from "./auto-lang";
import { handleClarification } from "./followup";
import { holdForVerification } from "./pending";

type VoiceRef = { file_id: string; file_unique_id: string; duration: number; mime_type?: string; file_size?: number };
type PhotoRef = { file_id: string; file_unique_id: string };

/** Похоже на жалобу, а не на название компании или команду. */
export function looksLikeComplaint(text: string): boolean {
  return text.length >= 40 || text.trim().split(/\s+/).length >= 6;
}

const MIN_TEXT_LENGTH = 15;
/** Границы Kotib AI: до 5 минут и 25 МБ на файл. */
const MAX_VOICE_SECONDS = KOTIB_MAX_SECONDS;
const MAX_VOICE_BYTES = KOTIB_MAX_BYTES;

/**
 * Требует подтверждённого пользователя. Неподтверждённому не отвечаем «через /start»:
 * сохраняем присланное черновиком и сразу шлём кнопку «Поделиться номером».
 */
export async function requireUser(ctx: BotContext): Promise<boolean> {
  if (ctx.user?.verifiedAt) return true;
  await holdForVerification(ctx);
  return false;
}

/** Черновик, к которому можно вернуться: есть текст и не истёк срок. */
export function unfinishedDraft(ctx: BotContext): Draft | null {
  const draft = ctx.session.draft;
  if (!draft?.text || Date.now() - draft.createdAt > DRAFT_TTL_MS) return null;
  return draft;
}

/** Пауза, после которой новый текст — скорее новая жалоба, чем продолжение. */
export const DRAFT_STALE_MS = 30 * 60_000;

/** Предлагает «Продолжить / Начать заново» и ждёт нажатия: до него новый ввод только откладывается. */
export async function offerResume(ctx: BotContext, draft: Draft): Promise<void> {
  ctx.session.step = "resume_offer";
  const excerpt = draft.text.length > 120 ? `${draft.text.slice(0, 120)}…` : draft.text;
  await ctx.reply(ctx.t("intake.resumeOffer", { excerpt: maskPii(excerpt).text }), {
    reply_markup: resumeKeyboard(ctx.t),
  });
}

/** Голос или фото, пока ждём нажатия: напоминаем про кнопки и ничего не трогаем. */
async function repeatResumeOffer(ctx: BotContext): Promise<boolean> {
  if (ctx.session.step !== "resume_offer") return false;
  const unfinished = unfinishedDraft(ctx);
  if (!unfinished) {
    ctx.session.step = "awaiting_problem";
    return false;
  }
  await offerResume(ctx, unfinished);
  return true;
}

export async function askProblem(ctx: BotContext, opts: { fresh?: boolean } = {}): Promise<void> {
  const unfinished = opts.fresh ? null : unfinishedDraft(ctx);
  if (unfinished) return offerResume(ctx, unfinished);
  ctx.session.step = "awaiting_problem";
  ctx.session.draft = emptyDraft();
  await ctx.reply(ctx.t("intake.ask"), { reply_markup: startTopicKeyboard(ctx.t) });
}

function currentDraft(ctx: BotContext): Draft {
  const draft = ctx.session.draft;
  if (!draft || Date.now() - draft.createdAt > DRAFT_TTL_MS) {
    ctx.session.draft = emptyDraft();
  }
  return ctx.session.draft!;
}

/**
 * Согласие с офертой на карточке первого отзыва. Пользователю, который уже
 * принял текущую редакцию, галочка не показывается.
 */
function offerState(ctx: BotContext): { needed: boolean; accepted: boolean } {
  const ok = accepted(ctx.user?.offerVersion);
  return { needed: !ok, accepted: ok };
}

/** Сколько банков показываем кнопками в вопросе об эмитенте карты. */
const ISSUERS_SHOWN = 8;

/** Отзыв про карту без банка: «Какой банк выпустил карту Humo?» */
async function showIssuerPicker(ctx: BotContext, catalog: Catalog, status?: Status | null): Promise<void> {
  const draft = ctx.session.draft!;
  ctx.session.step = "card_issuer";
  const system = catalog.companies.find((c) => c.slug === draft.companySlug)?.name ?? "";
  const text = ctx.t("card.issuerAsk", { system });
  const extra = { reply_markup: issuerPicker(issuerOptions(catalog.companies).slice(0, ISSUERS_SHOWN), ctx.t) };
  if (status) await status.update(text, extra);
  else await ctx.reply(text, extra);
}

/** Карточка подтверждения — на месте статуса, если он есть. */
async function showCard(ctx: BotContext, catalog: Catalog, status?: Status | null): Promise<void> {
  const draft = ctx.session.draft!;
  // Отзыв про карту: без банка-эмитента карточку не показываем, сначала спросим банк.
  if (isCardSystem(draft.companySlug) && !draft.cardIssuerSlug) return showIssuerPicker(ctx, catalog, status);
  draft.touchedAt = Date.now();
  ctx.session.step = "confirm";
  const offer = offerState(ctx);
  const card = renderDraftCard(ctx.t, ctx.lang, draft, catalog);
  // Условие согласия — строкой в самой карточке: лишнего сообщения не шлём.
  const text = offer.needed
    ? `${card}\n\n${ctx.t("offer.consent", { url: offerUrl(ctx.lang) })}`
    : card;
  const category = catalog.companies.find((c) => c.slug === draft.companySlug)?.category;
  const extra = {
    reply_markup: confirmKeyboard(ctx.t, category, offer),
    parse_mode: "HTML" as const,
  };
  if (status) await status.update(text, extra);
  else await ctx.reply(text, { ...extra, link_preview_options: { is_disabled: true } });
}

async function showCompanyChooser(ctx: BotContext, catalog: Catalog, status?: Status | null): Promise<void> {
  const draft = ctx.session.draft!;
  const candidates = (draft.classification?.candidateSlugs ?? [])
    .map((slug) => catalog.companies.find((c) => c.slug === slug))
    .filter((c): c is NonNullable<typeof c> => Boolean(c))
    .slice(0, 3);
  ctx.session.step = "company_search";
  // Кандидатов нет — сразу просим название, без лишнего нажатия «Другая».
  const text = candidates.length ? ctx.t("company.choose") : ctx.t("company.type");
  const extra = candidates.length ? { reply_markup: companyPicker(candidates, ctx.t) } : {};
  if (status) await status.update(text, extra);
  else await ctx.reply(text, extra);
}

/** Текст жалобы (набранный или распознанный) → классификация → карточка. */
export async function processComplaintText(
  ctx: BotContext,
  text: string,
  status?: Status,
): Promise<void> {
  await adoptTextLang(ctx, text);
  const draft = currentDraft(ctx);
  // Ответ на «когда и чего хотите?» — в поля «Когда» / «Чего хочет», текст жалобы не трогаем.
  if (draft.pendingQuestion === "when_or_ask" && draft.classification) {
    return applyWhenAskAnswer(ctx, draft, text, status);
  }
  // Новая жалоба сверх лимита — не начинаем (текст сохраняем в черновике).
  const isNew = !draft.text;
  draft.touchedAt = Date.now();
  // Дописанный в карточке текст дополняет жалобу, а не заменяет её.
  draft.text = draft.text ? `${draft.text}\n${text}`.trim() : text.trim();

  if (draft.text.length < MIN_TEXT_LENGTH) {
    ctx.session.step = "awaiting_problem";
    if (status) await status.update(ctx.t("intake.tooShort"));
    else await ctx.reply(ctx.t("intake.tooShort"));
    return;
  }
  if (isNew && (await refuseOverLimit(ctx, status))) return;

  showTyping(ctx);
  if (status) await status.update(ctx.t("intake.analyzing"));
  else status = await Status.start(ctx, ctx.t("intake.analyzing"));
  const catalog = await getCatalog();
  const analyzed = await analyzeComplaint({
    text: draft.text,
    catalog,
    useLlm: takeLlmBudget(ctx.session, Date.now()),
    companySlug: draft.companySlug,
    companyPickedByUser: draft.companyPickedByUser,
    ask: draft.ask,
    incidentDate: draft.answeredDate,
    askedMissing: draft.askedMissing,
    fromImage: draft.fromImage,
  });
  const classification = analyzed.classification;
  // Тему, выбранную пользователем вручную, тоже сохраняем.
  if (draft.topicPickedByUser && draft.classification) classification.topicSlug = draft.classification.topicSlug;
  // Тема с первого экрана: человек сам сказал, о чём речь.
  if (!draft.topicPickedByUser && draft.preTopicSlug) {
    classification.topicSlug = draft.preTopicSlug;
    draft.topicPickedByUser = true;
  }
  draft.classification = classification;
  draft.companySlug = analyzed.companySlug;
  await track({
    name: "complaint_classified",
    userId: ctx.user?.id,
    source: "bot",
    props: {
      classified_by: classification.source,
      company: classification.companySlug,
      company_confidence: classification.companyConfidence,
      topic: classification.topicSlug,
      urgency: classification.urgency,
    },
  });

  await afterDecision(ctx, draft, analyzed.decision, catalog, status);
}

async function applyWhenAskAnswer(ctx: BotContext, draft: Draft, text: string, status?: Status): Promise<void> {
  draft.pendingQuestion = undefined;
  draft.touchedAt = Date.now();
  showTyping(ctx);
  if (status) await status.update(ctx.t("intake.analyzing"));
  else status = await Status.start(ctx, ctx.t("intake.analyzing"));
  const answer = await extractWhenAsk(text, { useLlm: takeLlmBudget(ctx.session, Date.now()) });
  if (answer.incidentDate) draft.answeredDate = answer.incidentDate;
  if (answer.ask) draft.ask = answer.ask;
  await track({
    name: "complaint_clarification_answered",
    userId: ctx.user?.id,
    source: "bot",
    props: { has_date: Boolean(answer.incidentDate), has_ask: Boolean(answer.ask) },
  });
  const catalog = await getCatalog();
  const analyzed = await analyzeComplaint({
    text: draft.text,
    catalog,
    useLlm: false,
    companySlug: draft.companySlug,
    companyPickedByUser: draft.companyPickedByUser,
    ask: draft.ask,
    incidentDate: draft.answeredDate,
    askedMissing: draft.askedMissing,
    fromImage: draft.fromImage,
  });
  draft.classification = { ...analyzed.classification, topicSlug: draft.classification!.topicSlug };
  draft.companySlug = analyzed.companySlug;
  await afterDecision(ctx, draft, analyzed.decision, catalog, status);
}

/** Показ решения арбитра: вопрос, мягкий отказ, выбор компании или карточка. */
async function afterDecision(
  ctx: BotContext,
  draft: Draft,
  decision: IntakeDecision,
  catalog: Catalog,
  status: Status,
): Promise<void> {
  if (decision.status === "blocked") return refuseDraft(ctx, decision.reason, status);
  if (decision.status === "need") {
    // Компанию не называют — не отказываем текстом, а показываем выбор:
    // это и есть просьба назвать компанию, и черновик при этом цел.
    if (decision.missing === "company") return showCompanyChooser(ctx, catalog, status);
    draft.askedMissing = [...(draft.askedMissing ?? []), decision.missing];
    // Ответ про событие — это и есть текст жалобы; «когда / чего хотите» — отдельные поля.
    draft.pendingQuestion = decision.missing === "when_or_ask" ? "when_or_ask" : undefined;
    ctx.session.step = "awaiting_problem";
    await status.update(ctx.t(`intake.need.${decision.missing}`));
    return;
  }

  if (!draft.companySlug) {
    await showCompanyChooser(ctx, catalog, status);
    return;
  }
  await showCard(ctx, catalog, status);
}

/** 5 жалоб в час / 15 в сутки на аккаунт. true — лимит, пользователю уже ответили. */
async function refuseOverLimit(ctx: BotContext, status?: Status | null): Promise<boolean> {
  if (!ctx.user) return false;
  const hit = complaintLimitHit(await countRecentComplaints(ctx.user.id));
  if (!hit) return false;
  ctx.session.step = "idle";
  await track({ name: "complaint_rate_limited", userId: ctx.user.id, source: "bot", props: { window: hit } });
  const text = ctx.t(hit === "day" ? "limits.complaintsDay" : "limits.complaintsHour");
  if (status) await status.update(text);
  else await ctx.reply(text);
  return true;
}

/**
 * Не публикуем и объясняем почему. Черновик остаётся: после оскорблений
 * и рекламы новый текст заменяет старый, после частного лица — дописывается.
 */
async function refuseDraft(ctx: BotContext, reason: Refusal, status?: Status | null): Promise<void> {
  // «Какой компании сотрудник» дописывается к черновику, остальное заменяет его.
  ctx.session.step = reason === "private_person" ? "awaiting_problem" : "edit_text";
  await track({
    name: "complaint_refused",
    userId: ctx.user?.id,
    source: "bot",
    props: { reason },
  });
  const text = ctx.t(`intake.refuse.${reason}`);
  if (status) await status.update(text);
  else await ctx.reply(text);
}

export async function handleText(
  ctx: BotContext,
  text: string,
  opts: { forwarded?: boolean } = {},
): Promise<void> {
  if (!ctx.user?.verifiedAt) return holdForVerification(ctx);

  if (ctx.session.step === "clarify") return handleClarification(ctx, text);

  // Ждём «Продолжить / Начать заново»: текст не разбираем, а держим до «Начать заново».
  if (ctx.session.step === "resume_offer") {
    const unfinished = unfinishedDraft(ctx);
    if (unfinished) {
      ctx.session.queuedText = text;
      return offerResume(ctx, unfinished);
    }
    ctx.session.step = "awaiting_problem";
  }

  if (ctx.session.step === "edit_text" && ctx.session.draft) {
    // Исправленный текст заменяет старый целиком; компания и тема, выбранные вручную, остаются.
    ctx.session.draft.text = "";
    ctx.session.draft.transcript = null;
    await processComplaintText(ctx, text);
    return;
  }

  // Ждём банк карты: короткий текст — название банка, ищем только среди банков.
  if (ctx.session.step === "card_issuer" && ctx.session.draft && !opts.forwarded && !looksLikeComplaint(text)) {
    const catalog = await getCatalog();
    const banks = new Set(issuerOptions(catalog.companies).map((c) => c.slug));
    const found = searchCompanies(text, catalog).filter((c) => banks.has(c.slug));
    if (!found.length) {
      await ctx.reply(ctx.t("company.notFound", { query: text.slice(0, 50) }));
      return;
    }
    await ctx.reply(ctx.t("company.results"), { reply_markup: issuerPicker(found.slice(0, ISSUERS_SHOWN), ctx.t) });
    return;
  }

  // В поиске компании длинный текст — это уже жалоба (или её продолжение), а не название.
  // Пересланное сообщение — всегда текст жалобы (переписка с банком, SMS), не название компании.
  if (ctx.session.step === "company_search" && !opts.forwarded && !looksLikeComplaint(text)) {
    const catalog = await getCatalog();
    const found = searchCompanies(text, catalog);
    if (!found.length) {
      await ctx.reply(ctx.t("company.notFound", { query: text.slice(0, 50) }));
      return;
    }
    await ctx.reply(ctx.t("company.results"), { reply_markup: companyPicker(found, ctx.t) });
    return;
  }

  // Вернулся после паузы с новым текстом, а старая жалоба не дописана — спросим, что делать.
  const unfinished = unfinishedDraft(ctx);
  if (unfinished && Date.now() - (unfinished.touchedAt ?? unfinished.createdAt) > DRAFT_STALE_MS) {
    ctx.session.queuedText = text;
    await offerResume(ctx, unfinished);
    return;
  }
  await processComplaintText(ctx, text);
}

export async function handleVoice(ctx: BotContext): Promise<void> {
  // Голосовое, присланный аудиофайл и кружок — один путь.
  const media = ctx.message?.voice ?? ctx.message?.audio ?? ctx.message?.video_note;
  if (!media) return;
  if (!ctx.user?.verifiedAt) return holdForVerification(ctx);
  if (await repeatResumeOffer(ctx)) return;
  await startVoice(ctx, {
    ...media,
    mime_type: "mime_type" in media ? media.mime_type : "video/mp4",
  });
}

export async function startVoice(ctx: BotContext, voice: VoiceRef): Promise<void> {
  if (voice.duration > MAX_VOICE_SECONDS) {
    await ctx.reply(ctx.t("intake.voiceTooLong", { max: MAX_VOICE_SECONDS / 60 }));
    return;
  }
  if ((voice.file_size ?? 0) > MAX_VOICE_BYTES) {
    await ctx.reply(ctx.t("intake.voiceTooBig"));
    return;
  }
  const stt = getSpeechToText();
  if (!stt) {
    await ctx.reply(ctx.t("intake.voiceUnavailable"));
    return;
  }
  // Распознавание — платный вызов: считаем его в том же бюджете, что LLM и vision.
  if (!takeLlmBudget(ctx.session, Date.now())) {
    await ctx.reply(ctx.t("intake.voiceBudget"));
    return;
  }

  // Сразу отвечаем «распознаю…», распознавание и классификация — в фоне:
  // цепочка STT + LLM может не уложиться в ответ webhook.
  const status = await Status.start(ctx, ctx.t("intake.transcribing"));
  await runInBackground(ctx, "voice", () => transcribeVoice(ctx, voice, stt, status));
}

async function transcribeVoice(
  ctx: BotContext,
  voice: VoiceRef,
  stt: NonNullable<ReturnType<typeof getSpeechToText>>,
  status: Status,
): Promise<void> {
  showTyping(ctx);
  const file = await ctx.api.getFile(voice.file_id);
  const bytes = await downloadTelegramFile(file.file_path!);
  const mimeType = voice.mime_type ?? "audio/ogg";

  if (bytes.length > MAX_VOICE_BYTES) {
    await status.update(ctx.t("intake.voiceTooBig"));
    return;
  }

  // Подсказки распознавателю: названия компаний (банки первыми) и платёжные системы.
  const catalog = await getCatalog();
  const keyterms = sttKeyterms(catalog.companies, { popularity: await companyPopularity() });
  let transcript;
  const started = Date.now();
  try {
    transcript = await stt.transcribe({
      audio: bytes,
      contentType: mimeType,
      // Язык передаём, только если человек выбрал его сам; иначе пусть определит провайдер.
      languageHint: ctx.session.langManual ? ctx.lang : undefined,
      keyterms,
    });
  } catch (error) {
    botLog(ctx, "transcription failed", error);
    await track({
      name: "voice_transcription_failed",
      userId: ctx.user!.id,
      source: "bot",
      props: { duration_s: voice.duration },
    });
    await status.update(ctx.t("intake.voiceFailed"));
    return;
  }

  await track({
    name: "voice_transcribed",
    userId: ctx.user!.id,
    source: "bot",
    props: {
      provider: transcript.provider,
      model: transcript.model,
      confidence: transcript.confidence,
      duration_s: voice.duration,
      latency_ms: Date.now() - started,
      lang_hint: ctx.lang,
    },
  });

  const draft = currentDraft(ctx);
  draft.voice = await storeComplaintFile({
    userId: ctx.user!.id,
    name: `${voice.file_unique_id}.ogg`,
    bytes,
    mimeType,
  }).catch((error) => {
    botLog(ctx, "voice upload failed", error);
    return null;
  });
  // Пост-обработка: «хамкор банк» → «Hamkorbank», заодно подсказывает компанию.
  const fixed = fixTranscript(transcript.text, buildVoiceIndex(catalog.companies));
  if (fixed.replacements.length) {
    botLog(ctx, `transcript fixed: ${fixed.replacements.map((r) => `${r.from}→${r.to}`).join(", ")}`);
  }
  draft.transcript = draft.transcript ? `${draft.transcript}\n${fixed.text}` : fixed.text;
  if (fixed.companySlug && !draft.companyPickedByUser) draft.companySlug = fixed.companySlug;

  // Отвечаем на языке распознанного текста (ручной выбор /lang не перебиваем).
  await adoptTextLang(ctx, fixed.text);
  // Показываем, что услышали: «Верно» — просто подтверждение, «Исправить» — замена текста.
  await ctx.reply(ctx.t("intake.recognized", { text: maskPii(fixed.text).text }), {
    reply_markup: transcriptKeyboard(ctx.t),
  });
  await processComplaintText(ctx, fixed.text, status);
}

/** «✅ Верно» под распознанным текстом: подтверждение без последствий. */
export async function onTranscriptOk(ctx: BotContext): Promise<void> {
  await ctx.answerCallbackQuery({ text: ctx.t("intake.recognizedOk") });
  await ctx.editMessageReplyMarkup().catch(() => undefined);
}

export async function handlePhoto(ctx: BotContext): Promise<void> {
  if (!ctx.message?.photo) return;
  if (!ctx.user?.verifiedAt) return holdForVerification(ctx);
  if (await repeatResumeOffer(ctx)) return;
  // Самый большой размер — последний в массиве.
  const photo = ctx.message.photo[ctx.message.photo.length - 1]!;
  // Скриншот к отзыву, только что опубликованному из Mini App на iPhone.
  const later = pendingPhotoFor(ctx.session, Date.now());
  if (later) return attachToPublished(ctx, photo, later);
  await attachPhoto(ctx, photo, { caption: ctx.message.caption?.trim() });
}

/** Снимок к уже опубликованному отзыву: те же правила, что у формы (Gemini, маска ПДн). */
export async function attachToPublished(
  ctx: BotContext,
  photo: PhotoRef,
  later: { complaintId: string; number: number },
): Promise<void> {
  ctx.session.photoFor = undefined;
  const status = await Status.start(ctx, ctx.t("intake.readingScreenshot"));
  await runInBackground(ctx, "photo-later", async () => {
    showTyping(ctx);
    let bytes: Uint8Array | null = null;
    try {
      const file = await ctx.api.getFile(photo.file_id);
      bytes = await downloadTelegramFile(file.file_path!);
    } catch (error) {
      botLog(ctx, "photo download failed", error);
    }
    const result = bytes
      ? await attachLaterPhoto({ complaintId: later.complaintId, userId: ctx.user!.id, bytes })
      : "failed";
    const keyboard = openComplaintKeyboard(later.number, ctx.lang, ctx.t("btn.openComplaint"));
    const text =
      result === "ok"
        ? ctx.t("photoLater.attached", { number: later.number })
        : result === "rejected"
          ? ctx.t("photoLater.rejected")
          : ctx.t("photoLater.failed");
    // Не документ — даём прислать другой снимок к тому же отзыву.
    if (result === "rejected") ctx.session.photoFor = { ...later, at: Date.now() };
    await status.update(text, keyboard ? { reply_markup: keyboard } : undefined);
  });
}

/** Фото в черновик. quiet — без подсказок (фото, присланные до подтверждения номера). */
export async function attachPhoto(
  ctx: BotContext,
  photo: PhotoRef,
  opts: { caption?: string; quiet?: boolean } = {},
): Promise<void> {
  const draft = currentDraft(ctx);
  const caption = opts.caption;

  // Фото — дополнение: если хранилище недоступно, жалоба всё равно идёт дальше.
  let bytes: Uint8Array | null = null;
  try {
    const file = await ctx.api.getFile(photo.file_id);
    bytes = await downloadTelegramFile(file.file_path!);
  } catch (error) {
    botLog(ctx, "photo download failed", error);
  }

  // Gemini сначала решает, документ ли это (чек, SMS, скрин) — мемы и селфи не прикладываем.
  const image = bytes;
  if (image && !opts.quiet && canReadScreenshots() && takeLlmBudget(ctx.session, Date.now())) {
    const status = await Status.start(ctx, ctx.t("intake.readingScreenshot"));
    await runInBackground(ctx, "photo", async () => {
      showTyping(ctx);
      const reading = await readEvidence(image);
      await track({
        name: "complaint_screenshot_read",
        userId: ctx.user!.id,
        source: "bot",
        props: {
          relevant: reading?.relevant ?? null,
          found_text: Boolean(reading?.text),
          chars: reading?.text?.length ?? 0,
          pii_boxes: reading?.pii.length ?? 0,
          has_facts: hasFacts(reading?.facts),
        },
      });
      if (reading && !reading.relevant) {
        await track({ name: "complaint_photo_rejected", userId: ctx.user!.id, source: "bot" });
        await status.update(ctx.t("intake.photoRejected"));
        // Жалобу разбираем по подписи как обычно.
        if (caption) await processComplaintText(ctx, caption);
        else if (!draft.text) ctx.session.step = "awaiting_problem";
        return;
      }
      // ПДн на картинке закрашиваем до сохранения; не смогли — картинку не храним.
      let bytesToStore: Uint8Array | null = image;
      let redacted = false;
      if (reading?.pii.length) {
        const masked = await redactImage(image, (w, h) => piiRects(reading.pii, w, h));
        bytesToStore = masked?.bytes ?? null;
        redacted = Boolean(masked);
        await track({
          name: "complaint_photo_redacted",
          userId: ctx.user!.id,
          source: "bot",
          props: { boxes: reading.pii.length, ok: redacted },
        });
      }
      const stored = bytesToStore
        ? await storePhoto(ctx, draft, photo, bytesToStore, { redacted, facts: reading?.facts ?? null })
        : false;
      if (!stored && reading?.pii.length) await status.update(ctx.t("intake.photoRedactFailed"));
      if (caption) return processComplaintText(ctx, caption, status);
      if (!draft.text && reading?.text && reading.text.length >= MIN_TEXT_LENGTH) {
        // Текст со скриншота: рекламу по нему не определяем (это может быть SMS банка).
        draft.fromImage = true;
        return processComplaintText(ctx, reading.text, status);
      }
      await afterPhoto(ctx, draft, stored, status);
    });
    return;
  }

  const stored = image ? await storePhoto(ctx, draft, photo, image) : false;
  if (!stored) {
    await track({ name: "complaint_photo_failed", userId: ctx.user!.id, source: "bot" });
    await ctx.reply(ctx.t("intake.photoFailed"));
  }
  if (caption) {
    await processComplaintText(ctx, caption);
    return;
  }
  if (opts.quiet) return;
  await afterPhoto(ctx, draft, stored, null);
}

async function storePhoto(
  ctx: BotContext,
  draft: Draft,
  photo: PhotoRef,
  bytes: Uint8Array,
  meta: { redacted?: boolean; facts?: EvidenceFacts | null } = {},
): Promise<boolean> {
  const stored = await storeComplaintFile({
    userId: ctx.user!.id,
    name: `${photo.file_unique_id}.jpg`,
    bytes,
    mimeType: "image/jpeg",
  }).catch((error: unknown) => {
    botLog(ctx, "photo upload failed", error);
    return null;
  });
  if (!stored) return false;
  draft.photos.push({ ...stored, redacted: meta.redacted ?? false, facts: meta.facts ?? null });
  await track({
    name: "complaint_photo_attached",
    userId: ctx.user!.id,
    source: "bot",
    props: { photos: draft.photos.length },
  });
  return true;
}

/** Фото без подписи и без текста со скрина: подтверждаем и ждём описание. */
async function afterPhoto(ctx: BotContext, draft: Draft, stored: boolean, status: Status | null): Promise<void> {
  const say = async (text: string) => (status ? status.update(text) : ctx.reply(text));
  if (ctx.session.step === "confirm") {
    if (stored) await say(ctx.t("intake.photoAttached", { count: draft.photos.length }));
    return;
  }
  ctx.session.step = "awaiting_problem";
  if (stored) await say(ctx.t("intake.photoAdded", { count: draft.photos.length }));
  else if (!draft.text) await say(ctx.t("intake.ask"));
}

export async function onChangeCompany(ctx: BotContext): Promise<void> {
  await ctx.answerCallbackQuery();
  if (!ctx.session.draft?.text) {
    await ctx.reply(ctx.t("intake.draftExpired"));
    return;
  }
  await showCompanyChooser(ctx, await getCatalog(), Status.fromCallback(ctx));
}

/** «Другая»: компании нет среди кандидатов — ищем по названию. */
export async function onOtherCompany(ctx: BotContext): Promise<void> {
  await ctx.answerCallbackQuery();
  if (!ctx.session.draft?.text) {
    await ctx.reply(ctx.t("intake.draftExpired"));
    return;
  }
  ctx.session.step = "company_search";
  await Status.fromCallback(ctx)?.update(ctx.t("company.type"));
}

export async function onChangeTopic(ctx: BotContext): Promise<void> {
  await ctx.answerCallbackQuery();
  const draft = ctx.session.draft;
  if (!draft?.text || !draft.classification) {
    await ctx.reply(ctx.t("intake.draftExpired"));
    return;
  }
  const catalog = await getCatalog();
  const category = catalog.companies.find((c) => c.slug === draft.companySlug)?.category ?? null;
  const topics = catalog.topics
    .filter((t) => t.category === category || t.category === null)
    // Сначала темы отрасли, общие («другое») — в конце.
    .sort((a, b) => Number(a.category === null) - Number(b.category === null))
    .map((t) => ({ slug: t.slug, name: ctx.lang === "ru" ? t.nameRu : t.nameUz }));
  const status = Status.fromCallback(ctx);
  if (status) await status.update(ctx.t("topic.choose"), { reply_markup: topicPicker(topics) });
  else await ctx.reply(ctx.t("topic.choose"), { reply_markup: topicPicker(topics) });
}

/**
 * Тема выбрана кнопкой на первом экране: запоминаем и просим рассказать случай.
 * Это только подсказка — текст можно прислать и не нажимая ничего.
 */
export async function onStartTopic(ctx: BotContext, slug: string): Promise<void> {
  await ctx.answerCallbackQuery();
  if (!(await requireUser(ctx))) return;
  const catalog = await getCatalog();
  const topic = catalog.topics.find((t) => t.slug === slug);
  if (!topic) return;
  const draft = currentDraft(ctx);
  draft.preTopicSlug = slug;
  draft.touchedAt = Date.now();
  ctx.session.step = "awaiting_problem";
  await track({
    name: "complaint_topic_prefilled",
    userId: ctx.user?.id,
    source: "bot",
    props: { topic: slug },
  });
  await ctx.reply(
    ctx.t("intake.startPicked", { topic: ctx.lang === "ru" ? topic.nameRu : topic.nameUz }),
  );
}

export async function onPickTopic(ctx: BotContext, slug: string): Promise<void> {
  await ctx.answerCallbackQuery();
  const draft = ctx.session.draft;
  const catalog = await getCatalog();
  if (!draft?.text || !draft.classification || !catalog.topics.some((t) => t.slug === slug)) {
    await ctx.reply(ctx.t("intake.draftExpired"));
    return;
  }
  const aiTopic = draft.classification.topicSlug;
  draft.classification.topicSlug = slug;
  draft.topicPickedByUser = true;
  await track({
    name: "complaint_topic_corrected",
    userId: ctx.user?.id,
    source: "bot",
    props: { ai_topic: aiTopic, chosen_topic: slug, ai_was_right: aiTopic === slug },
  });
  await showCard(ctx, catalog, Status.fromCallback(ctx));
}

export async function onEditText(ctx: BotContext): Promise<void> {
  await ctx.answerCallbackQuery();
  if (!ctx.session.draft?.text) {
    await ctx.reply(ctx.t("intake.draftExpired"));
    return;
  }
  ctx.session.step = "edit_text";
  await ctx.editMessageReplyMarkup().catch(() => undefined);
  await ctx.reply(ctx.t("intake.editText"));
}

export async function onPickCompany(ctx: BotContext, slug: string): Promise<void> {
  await ctx.answerCallbackQuery();
  const draft = ctx.session.draft;
  const catalog = await getCatalog();
  if (!draft?.text || !catalog.companies.some((c) => c.slug === slug)) {
    await ctx.reply(ctx.t("intake.draftExpired"));
    return;
  }
  const aiSlug = draft.classification?.companySlug ?? null;
  draft.companySlug = slug;
  draft.companyPickedByUser = true;
  draft.cardIssuerSlug = null;
  await track({
    name: "complaint_company_corrected",
    userId: ctx.user?.id,
    source: "bot",
    // Метрика качества классификации: как часто AI ошибается или не уверен.
    props: { ai_company: aiSlug, chosen_company: slug, ai_was_right: aiSlug === slug },
  });
  await showCard(ctx, catalog, Status.fromCallback(ctx));
}

export async function onPickIssuer(ctx: BotContext, slug: string): Promise<void> {
  await ctx.answerCallbackQuery();
  const draft = ctx.session.draft;
  const catalog = await getCatalog();
  if (!draft?.text || !issuerOptions(catalog.companies).some((c) => c.slug === slug)) {
    await ctx.reply(ctx.t("intake.draftExpired"));
    return;
  }
  draft.cardIssuerSlug = slug;
  await showCard(ctx, catalog, Status.fromCallback(ctx));
}

export async function onCancel(ctx: BotContext): Promise<void> {
  await ctx.answerCallbackQuery();
  await ctx.editMessageReplyMarkup().catch(() => undefined);
  if (ctx.session.draft?.text) {
    await track({ name: "complaint_draft_cancelled", userId: ctx.user?.id, source: "bot" });
  }
  ctx.session.draft = undefined;
  ctx.session.step = "idle";
  await ctx.reply(ctx.t("intake.cancelled"), { reply_markup: mainMenu(ctx.t) });
}

/** Галочка согласия: записываем акцепт и перерисовываем кнопки. */
export async function onOfferAccept(ctx: BotContext): Promise<void> {
  if (!(await requireUser(ctx))) {
    await ctx.answerCallbackQuery();
    return;
  }
  const user = ctx.user!;
  if (!accepted(user.offerVersion)) {
    await acceptOfferForUser(user.id, "bot");
    user.offerVersion = OFFER_VERSION;
  }
  await ctx.answerCallbackQuery({ text: ctx.t("offer.thanks") });
  const catalog = await getCatalog();
  const category = catalog.companies.find((c) => c.slug === ctx.session.draft?.companySlug)?.category;
  await ctx
    .editMessageReplyMarkup({
      reply_markup: confirmKeyboard(ctx.t, category, { needed: true, accepted: true }),
    })
    .catch(() => undefined);
}

export async function onPublish(ctx: BotContext): Promise<void> {
  if (!(await requireUser(ctx))) {
    await ctx.answerCallbackQuery();
    return;
  }
  // Без принятой оферты не публикуем: это условие договора, а не формальность.
  if (!accepted(ctx.user!.offerVersion)) {
    await ctx.answerCallbackQuery({ text: ctx.t("offer.required"), show_alert: true });
    return;
  }
  const draft = ctx.session.draft;
  if (!draft?.text || !draft.classification || Date.now() - draft.createdAt > DRAFT_TTL_MS) {
    await ctx.answerCallbackQuery();
    await ctx.reply(ctx.t("intake.draftExpired"));
    return;
  }
  const catalog = await getCatalog();
  const chosen = catalog.companies.find((c) => c.slug === draft.companySlug);
  if (!chosen) {
    await ctx.answerCallbackQuery();
    await showCompanyChooser(ctx, catalog);
    return;
  }
  // Отзыв про карту ложится на банк-эмитент; без банка — сначала спросим его.
  const card = resolveCard(chosen.slug, draft.cardIssuerSlug, draft.text, catalog.companies);
  if (card.status === "need_issuer") {
    await ctx.answerCallbackQuery();
    await showIssuerPicker(ctx, catalog, Status.fromCallback(ctx));
    return;
  }
  const company = catalog.companies.find((c) => c.slug === card.companySlug) ?? chosen;

  // Снимаем кнопки сразу, чтобы двойное нажатие не создало две жалобы.
  ctx.session.draft = undefined;
  ctx.session.step = "idle";
  await ctx.answerCallbackQuery();
  await ctx.editMessageReplyMarkup().catch(() => undefined);

  const topic = catalog.topics.find((t) => t.slug === draft.classification!.topicSlug);
  // Сбой записи — черновик возвращаем, чтобы «Попробовать ещё раз» не потеряло текст.
  const result = await submitComplaint({
    authorId: ctx.user!.id,
    companyId: company.id,
    cardSystem: card.status === "card" ? card.system : null,
    topicId: topic?.id ?? null,
    lang: ctx.lang,
    source: "bot",
    rawText: draft.text,
    transcript: draft.transcript,
    voice: draft.voice,
    photos: draft.photos,
    classification: draft.classification,
    ask: draft.ask ?? null,
  }).catch((error: unknown) => {
    ctx.session.draft = draft;
    ctx.session.step = "confirm";
    throw error;
  });

  // Лимит или отказ арбитра: черновик возвращаем, человек ничего не теряет.
  if (result.status !== "published") {
    ctx.session.draft = draft;
    ctx.session.step = "confirm";
    if (result.status === "limit") {
      await track({ name: "complaint_rate_limited", userId: ctx.user!.id, source: "bot", props: { window: result.window } });
      await ctx.reply(ctx.t(result.window === "day" ? "limits.complaintsDay" : "limits.complaintsHour"));
      return;
    }
    if (result.status === "blocked") return refuseDraft(ctx, result.reason);
    // Осталось только «нет компании»: просим выбрать её, черновик не трогаем.
    return showCompanyChooser(ctx, await getCatalog());
  }
  const created = result.complaint;


  // Одно сообщение на месте карточки: ссылка и два следующих шага.
  // Эскалация (ЦБ) отсюда убрана — она будет в лестнице эскалации.
  const values = {
    number: `<b>#${created.number}</b>`,
    company: escapeHtml(company.name),
    url: complaintUrl(created.number, ctx.lang),
  };
  const published =
    created.kind === "signal"
      ? ctx.t("intake.publishedSignal", { ...values, count: created.incident?.meToo ?? 1 })
      : created.kind === "thanks"
        ? ctx.t("intake.publishedThanks", values)
        : ctx.t("intake.published", values);
  const extra = { reply_markup: publishedKeyboard(ctx.t), parse_mode: "HTML" as const };
  const status = Status.fromCallback(ctx);
  if (status) await status.update(published, extra);
  else await ctx.reply(published, { ...extra, link_preview_options: { is_disabled: true } });

  // «У других было так же» — только для конкретных жалоб и только если похожих ≥ 3.
  if (created.kind === "case") {
    const similar = await similarStats(created.id).catch((error: unknown) => {
      console.error("[bot] similar stats failed", error);
      return null;
    });
    if (similar && worthShowing(similar)) await ctx.reply(renderSimilar(ctx, similar));
  }
}

export function renderSimilar(ctx: BotContext, s: SimilarStats): string {
  const lines = [
    ctx.t("similar.title"),
    ctx.t("similar.counts", {
      company: s.companyName,
      topic: ctx.lang === "ru" ? s.topicRu : s.topicUz,
      total: s.total,
      resolved: s.resolved,
    }),
  ];
  if (s.avgResolveMs !== null) lines.push(ctx.t("similar.avg", { time: formatDuration(ctx.t, s.avgResolveMs) }));
  if (s.helped.length) lines.push("", ctx.t("similar.helped"), ...s.helped.map((h) => `• ${h}`));
  return lines.join("\n");
}

/** «Попробовать ещё раз»: продолжаем с того места, где сломалось, по черновику в сессии. */
export async function onRetry(ctx: BotContext): Promise<void> {
  await ctx.answerCallbackQuery();
  await ctx.editMessageReplyMarkup().catch(() => undefined);
  if (!(await requireUser(ctx))) return;
  const draft = ctx.session.draft;
  if (draft?.text && Date.now() - draft.createdAt <= DRAFT_TTL_MS) {
    if (draft.classification) return showCard(ctx, await getCatalog());
    // processComplaintText дописывает текст к черновику — не удваиваем.
    const text = draft.text;
    draft.text = "";
    return processComplaintText(ctx, text);
  }
  return askProblem(ctx);
}

/** «Продолжить»: карточка незаконченной жалобы (или выбор компании, если её нет). */
export async function onResumeDraft(ctx: BotContext): Promise<void> {
  await ctx.answerCallbackQuery();
  await ctx.editMessageReplyMarkup().catch(() => undefined);
  ctx.session.queuedText = undefined;
  if (!(await requireUser(ctx))) return;
  const draft = unfinishedDraft(ctx);
  if (!draft) return askProblem(ctx, { fresh: true });
  if (!draft.classification) {
    const text = draft.text;
    draft.text = "";
    return processComplaintText(ctx, text);
  }
  const catalog = await getCatalog();
  if (!draft.companySlug) return showCompanyChooser(ctx, catalog);
  return showCard(ctx, catalog);
}

/** «Начать заново»: старый черновик удаляем; если пришёл новый текст — сразу разбираем его. */
export async function onRestartDraft(ctx: BotContext): Promise<void> {
  await ctx.answerCallbackQuery();
  await ctx.editMessageReplyMarkup().catch(() => undefined);
  if (!(await requireUser(ctx))) return;
  const queued = ctx.session.queuedText;
  ctx.session.queuedText = undefined;
  if (ctx.session.draft?.text) {
    await track({ name: "complaint_draft_cancelled", userId: ctx.user?.id, source: "bot", props: { via: "restart" } });
  }
  ctx.session.draft = undefined;
  if (queued) return processComplaintText(ctx, queued);
  return askProblem(ctx, { fresh: true });
}
