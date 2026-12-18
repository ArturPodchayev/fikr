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

export function confirmKeyboard(t: BotT): InlineKeyboard {
  return new InlineKeyboard()
    .text(t("btn.publish"), encodeCallback({ kind: "publish" }))
    .row()
    .text(t("btn.changeCompany"), encodeCallback({ kind: "changeCompany" }))
    .text(t("btn.cancel"), encodeCallback({ kind: "cancel" }));
}

export function companyPicker(
  companies: { slug: string; name: string }[],
  t: BotT,
): InlineKeyboard {
  const kb = new InlineKeyboard();
  companies.forEach((c, i) => {
    kb.text(c.name, encodeCallback({ kind: "pickCompany", slug: c.slug }));
    if (i % 2 === 1) kb.row();
  });
  return kb.row().text(t("btn.cancel"), encodeCallback({ kind: "cancel" }));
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
