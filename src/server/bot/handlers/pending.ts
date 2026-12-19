import "server-only";
import { emptyDraft, type BotContext, type Pending } from "../context";
import { menuLabels } from "../i18n";
import { adoptTextLang } from "./auto-lang";
import { askContact } from "./contact";
import { attachPhoto, processComplaintText, startVoice } from "./intake";

/**
 * Пользователь сразу пишет жалобу, ещё не подтвердив номер: сохраняем
 * текст / голос / фото в сессии, просим контакт и продолжаем после него.
 */
export async function holdForVerification(ctx: BotContext): Promise<void> {
  const msg = ctx.message;
  const pending: Pending = ctx.session.pending ?? {};
  // «Привет» или набранный вручную номер — не жалоба: просто просим контакт.
  if (msg?.text && isComplaintText(msg.text)) {
    // Просьбу о контакте — уже на языке жалобы.
    await adoptTextLang(ctx, msg.text);
    pending.text = pending.text ? `${pending.text}\n${msg.text}` : msg.text;
  }
  if (msg?.voice) {
    pending.voice = {
      fileId: msg.voice.file_id,
      uniqueId: msg.voice.file_unique_id,
      duration: msg.voice.duration,
      mimeType: msg.voice.mime_type,
    };
  }
  if (msg?.photo?.length) {
    const photo = msg.photo[msg.photo.length - 1]!;
    pending.photos = [...(pending.photos ?? []), { fileId: photo.file_id, uniqueId: photo.file_unique_id }];
    if (msg.caption) pending.text = pending.text ? `${pending.text}\n${msg.caption}` : msg.caption;
  }
  const saved = Boolean(pending.text || pending.voice || pending.photos?.length);
  ctx.session.pending = saved ? pending : undefined;
  await askContact(ctx, saved);
}

/**
 * Текст, который стоит сохранить черновиком до подтверждения номера.
 * Не сохраняем команды, кнопки меню и набранный номер — всё остальное, даже короткое.
 */
export function isComplaintText(text: string): boolean {
  const t = text.trim();
  if (!t || t.startsWith("/")) return false;
  if (MENU_LABELS.has(t)) return false;
  return !/^[+\d\s()-]+$/.test(t);
}

const MENU_LABELS = new Set(
  (["new", "my", "now", "language"] as const).flatMap((key) => menuLabels(key)),
);

/** После подтверждения номера: продолжаем с присланного. false — продолжать нечего. */
export async function resumePending(ctx: BotContext): Promise<boolean> {
  const pending = ctx.session.pending;
  ctx.session.pending = undefined;
  if (!pending) return false;

  for (const photo of pending.photos ?? []) {
    await attachPhoto(ctx, { file_id: photo.fileId, file_unique_id: photo.uniqueId }, { quiet: true });
  }
  if (pending.voice) {
    // Текст (подпись к фото) — в черновик: распознанный голос допишется к нему.
    if (pending.text) {
      ctx.session.draft ??= emptyDraft();
      ctx.session.draft.text = [ctx.session.draft.text, pending.text].filter(Boolean).join("\n");
    }
    await startVoice(ctx, {
      file_id: pending.voice.fileId,
      file_unique_id: pending.voice.uniqueId,
      duration: pending.voice.duration,
      mime_type: pending.voice.mimeType,
    });
    return true;
  }
  if (pending.text) {
    await processComplaintText(ctx, pending.text);
    return true;
  }
  return Boolean(pending.photos?.length);
}
