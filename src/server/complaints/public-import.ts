/**
 * Отбор постов для переноса из открытых источников (экспорт Telegram-чата).
 * Чистые функции: скрипт импорта отвечает только за БД и LLM.
 *
 * Берём сообщение, если оно от нужного автора, попало в окно по времени,
 * несёт ссылку на исходный пост и достаточно длинный текст. Реплики команды,
 * короткие вопросы и @упоминания отсеиваются этими же правилами.
 */

/** Короче этого — не отзыв, а реплика в чате. */
export const MIN_IMPORT_TEXT = 85;

export interface ExportMessage {
  id: number;
  date?: string;
  from?: string | null;
  text?: unknown;
  photo?: string;
}

export interface ImportCandidate {
  id: number;
  /** Время сообщения в экспорте (ISO без зоны, как его пишет Telegram). */
  date: string;
  text: string;
  /** Ссылка на исходный пост — она же ключ дедупа. */
  url: string;
  /** В посте было фото: мы его не переносим (там бывают ФИО и карты). */
  hasPhoto: boolean;
}

export type SkipReason = "author" | "window" | "no_link" | "too_short";

export interface Picked {
  candidates: ImportCandidate[];
  skipped: { id: number; reason: SkipReason; preview: string }[];
}

/** Текст сообщения: Telegram пишет его строкой или массивом кусков. */
export function messageText(message: ExportMessage): string {
  const t = message.text;
  if (typeof t === "string") return t;
  if (!Array.isArray(t)) return "";
  return t
    .map((part) =>
      typeof part === "string"
        ? part
        : typeof (part as { text?: unknown }).text === "string"
          ? (part as { text: string }).text
          : "",
    )
    .join("");
}

const LINK = /https?:\/\/(?:www\.)?facebook\.com\/share\/[^\s)]+/i;

/** Ссылка на исходный пост, без хвостового «?» и слэша — чтобы дедуп был устойчивым. */
export function extractSourceUrl(text: string): string | null {
  const found = LINK.exec(text);
  if (!found) return null;
  return found[0].replace(/[?&]+$/, "").replace(/\/+$/, "");
}

/** Текст без ссылки на источник: сама ссылка живёт отдельным полем. */
export function textWithoutLink(text: string): string {
  return text.replace(LINK, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function inWindow(date: string, since: string, until: string): boolean {
  return date >= since && date <= until;
}

/**
 * Отбор постов. `since`/`until` — префиксы ISO-времени экспорта
 * («2026-12-19T17:37», «2026-12-19T18:14:59»), сравнение строковое.
 */
export function pickCandidates(
  messages: ExportMessage[],
  opts: { from: string; since: string; until: string },
): Picked {
  const candidates: ImportCandidate[] = [];
  const skipped: Picked["skipped"] = [];
  const seen = new Set<string>();

  for (const m of messages) {
    const text = messageText(m).trim();
    const preview = text.slice(0, 60);
    if ((m.from ?? "") !== opts.from) continue; // чужие сообщения не считаем пропущенными
    if (!m.date || !inWindow(m.date, opts.since, opts.until)) {
      skipped.push({ id: m.id, reason: "window", preview });
      continue;
    }
    const url = extractSourceUrl(text);
    if (!url) {
      skipped.push({ id: m.id, reason: "no_link", preview });
      continue;
    }
    const body = textWithoutLink(text);
    if (body.length < MIN_IMPORT_TEXT) {
      skipped.push({ id: m.id, reason: "too_short", preview });
      continue;
    }
    if (seen.has(url)) continue; // один и тот же пост переслали дважды
    seen.add(url);
    candidates.push({ id: m.id, date: m.date, text: body, url, hasPhoto: Boolean(m.photo) });
  }

  return { candidates, skipped };
}
