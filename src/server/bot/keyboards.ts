import { InlineKeyboard, Keyboard } from "grammy";
import { encodeCallback } from "./callbacks";
import type { BotT } from "./i18n";

export function languageKeyboard(): InlineKeyboard {
  return new InlineKeyboard()
    .text("🇺🇿 O'zbekcha", encodeCallback({ kind: "lang", lang: "uz" }))
    .text("🇷🇺 Русский", encodeCallback({ kind: "lang", lang: "ru" }));
}

export function contactKeyboard(t: BotT): Keyboard {
  return new Keyboard().requestContact(t("shareContact")).resized().oneTime();
}

export function mainMenu(t: BotT): Keyboard {
  return new Keyboard()
    .text(t("menu.new"))
    .row()
    .text(t("menu.my"))
    .text(t("menu.now"))
    .row()
    .text(t("menu.language"))
    .resized()
    .persistent();
}

/** Карточка «Проверьте»: публикация и правка текста наверху, уточнения — ниже. */
/**
 * Карточка подтверждения. offer — состояние галочки согласия с офертой:
 * показываем её только тому, кто текущую редакцию ещё не принял.
 */
export function confirmKeyboard(
  t: BotT,
  companyCategory?: string | null,
  offer?: { needed: boolean; accepted: boolean },
): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  if (offer?.needed) {
    keyboard
      .text(
        offer.accepted ? t("btn.offerAccepted") : t("btn.offerAccept"),
        encodeCallback({ kind: "offerAccept" }),
      )
      .row();
  }
  return keyboard
    .text(t("btn.publish"), encodeCallback({ kind: "publish" }))
    .row()
    .text(t("btn.editText"), encodeCallback({ kind: "editText" }))
    .row()
    .text(
      companyCategory === "bank" ? t("btn.changeBank") : t("btn.changeCompany"),
      encodeCallback({ kind: "changeCompany" }),
    )
    .text(t("btn.changeTopic"), encodeCallback({ kind: "changeTopic" }));
}

/**
 * С чего начать: пять тем на первом экране. Это подсказка, а не обязательный шаг —
 * любой текст или голосовое принимаются и без нажатия.
 */
export const START_TOPICS = [
  { slug: "card_blocked", key: "start.card" },
  { slug: "transfer_failed", key: "start.transfer" },
  { slug: "app_bug", key: "start.app" },
  { slug: "loan", key: "start.loan" },
  { slug: "other", key: "start.other" },
] as const;

export function startTopicKeyboard(t: BotT): InlineKeyboard {
  const kb = new InlineKeyboard();
  START_TOPICS.forEach((topic, i) => {
    kb.text(t(`intake.${topic.key}` as Parameters<BotT>[0]), encodeCallback({ kind: "startTopic", slug: topic.slug }));
    if (i % 2 === 1) kb.row();
  });
  return kb;
}

/** Кандидаты (до трёх, по одному в ряд — длинные названия не обрезаются) и «Другая». */
export function companyPicker(
  companies: { slug: string; name: string }[],
  t: BotT,
): InlineKeyboard {
  const kb = new InlineKeyboard();
  for (const c of companies.slice(0, 3)) {
    kb.text(c.name, encodeCallback({ kind: "pickCompany", slug: c.slug })).row();
  }
  return kb.text(t("btn.otherCompany"), encodeCallback({ kind: "otherCompany" }));
}

/** Банк-эмитент карты: по два в ряд, «Другой банк» — написать название. */
export function issuerPicker(banks: { slug: string; name: string }[], t: BotT): InlineKeyboard {
  const kb = new InlineKeyboard();
  banks.forEach((bank, i) => {
    kb.text(bank.name, encodeCallback({ kind: "pickIssuer", slug: bank.slug }));
    if (i % 2 === 1) kb.row();
  });
  if (banks.length % 2 === 1) kb.row();
  return kb.text(t("btn.cancel"), encodeCallback({ kind: "cancel" }));
}

/** Темы по две в ряд. */
export function topicPicker(topics: { slug: string; name: string }[]): InlineKeyboard {
  const kb = new InlineKeyboard();
  topics.forEach((topic, i) => {
    kb.text(topic.name, encodeCallback({ kind: "pickTopic", slug: topic.slug }));
    if (i % 2 === 1) kb.row();
  });
  return kb;
}

/** После публикации: дальше — свои жалобы или новая. */
export function publishedKeyboard(t: BotT): InlineKeyboard {
  return new InlineKeyboard()
    .text(t("btn.myComplaints"), encodeCallback({ kind: "myComplaints" }))
    .text(t("btn.newComplaint"), encodeCallback({ kind: "newComplaint" }));
}

/** Под распознанным голосовым: подтвердить или прислать исправленный текст. */
export function transcriptKeyboard(t: BotT): InlineKeyboard {
  return new InlineKeyboard()
    .text(t("btn.transcriptOk"), encodeCallback({ kind: "transcriptOk" }))
    .text(t("btn.transcriptFix"), encodeCallback({ kind: "editText" }));
}

export function resumeKeyboard(t: BotT): InlineKeyboard {
  return new InlineKeyboard()
    .text(t("btn.resumeDraft"), encodeCallback({ kind: "resumeDraft" }))
    .text(t("btn.restartDraft"), encodeCallback({ kind: "restartDraft" }));
}

export function ratingKeyboard(complaintId: string): InlineKeyboard {
  const kb = new InlineKeyboard();
  for (let rating = 1; rating <= 5; rating++) {
    kb.text(`${rating} ⭐`, encodeCallback({ kind: "rate", complaintId, rating }));
  }
  return kb;
}

export function writeComplaintKeyboard(t: BotT): InlineKeyboard {
  return new InlineKeyboard().text(t("btn.writeComplaint"), encodeCallback({ kind: "newComplaint" }));
}
