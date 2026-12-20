import "server-only";
import { getVision } from "@/server/vision";
import { parseImageReading, type ImageReading } from "./screenshot";

/**
 * Скриншот как доказательство: Gemini достаёт факты (сумма, дата, компания)
 * и показывает, где на картинке ПДн — номер карты, ФИО, телефон. Эти места
 * закрашиваем ДО сохранения, оригинал без маски никуда не уходит.
 */

const SYSTEM = `You look at images that customers in Uzbekistan attach to complaints about companies.
Answer with JSON only:
{"kind":"DOCUMENT"|"OTHER","text":string|null,"facts":{"amount":number|null,"currency":string|null,"date":"YYYY-MM-DD"|null,"company":string|null},"pii":[{"label":"card"|"name"|"phone"|"pinfl"|"account","box_2d":[ymin,xmin,ymax,xmax]}]}
kind DOCUMENT: a bank SMS, payment receipt or cheque, app or website screen, error message, chat with support, bank statement, card or contract.
kind OTHER: anything else — a meme (even with captions), an animal, a selfie or person, a landscape, food, a random photo.
text (only for DOCUMENT): the text that matters for the complaint — sender or company name, what happened, amounts with currency, dates and times, error messages, transaction status. Keep the original language, each message on its own line, no comments, no translation.
Skip phone status bars, buttons, menu and navigation labels ("Вернуться на главную", "Далее", "Отправить", "Bosh sahifaga qaytish"), input placeholders, timestamps of chat bubbles and ads. For a chat with support keep only the messages themselves.
facts: the single most important charge in the document — amount as a plain number without separators, currency code (UZS, USD, EUR), the date of the operation, the company or bank name as printed. Unknown fields are null.
pii: every region that shows a card number (even partly), a person's full name, a phone number, a PINFL or an account number. box_2d is [ymin,xmin,ymax,xmax] normalized to 0-1000 of the image. Empty array if there is none.
Do not judge whether the text is advertising — only transcribe.`;

export interface EvidenceFacts {
  amount: number | null;
  currency: string | null;
  /** YYYY-MM-DD. */
  date: string | null;
  company: string | null;
}

export type PiiLabel = "card" | "name" | "phone" | "pinfl" | "account";

export interface PiiBox {
  label: PiiLabel;
  /** [ymin, xmin, ymax, xmax] в долях 0..1000, как отдаёт Gemini. */
  box: [number, number, number, number];
}

export interface EvidenceReading extends ImageReading {
  facts: EvidenceFacts;
  pii: PiiBox[];
}

export const EMPTY_FACTS: EvidenceFacts = { amount: null, currency: null, date: null, company: null };

/** Есть ли что показывать под отзывом: хотя бы один факт. */
export function hasFacts(facts: EvidenceFacts | null | undefined): boolean {
  return Boolean(facts && (facts.amount !== null || facts.date !== null || facts.company !== null));
}

const LABELS: PiiLabel[] = ["card", "name", "phone", "pinfl", "account"];

function parseFacts(raw: unknown): EvidenceFacts {
  if (!raw || typeof raw !== "object") return EMPTY_FACTS;
  const r = raw as Record<string, unknown>;
  const amount = typeof r.amount === "number" && Number.isFinite(r.amount) && r.amount > 0 ? r.amount : null;
  const currency = typeof r.currency === "string" && /^[A-Za-z]{3}$/.test(r.currency) ? r.currency.toUpperCase() : null;
  const date = typeof r.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : null;
  const company = typeof r.company === "string" && r.company.trim() ? r.company.trim().slice(0, 80) : null;
  return { amount, currency, date, company };
}

function parsePii(raw: unknown): PiiBox[] {
  if (!Array.isArray(raw)) return [];
  const boxes: PiiBox[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const label = typeof r.label === "string" ? (r.label.toLowerCase() as PiiLabel) : null;
    const box = r.box_2d ?? r.box;
    if (!label || !LABELS.includes(label) || !Array.isArray(box) || box.length !== 4) continue;
    const nums = box.map((n) => (typeof n === "number" ? n : Number(n)));
    if (nums.some((n) => !Number.isFinite(n) || n < 0 || n > 1000)) continue;
    const [ymin, xmin, ymax, xmax] = nums as [number, number, number, number];
    if (ymax <= ymin || xmax <= xmin) continue;
    boxes.push({ label, box: [ymin, xmin, ymax, xmax] });
  }
  return boxes.slice(0, 20);
}

/** Разбор ответа модели. null — не поняли ответ (фото прикладываем как есть, без метки). */
export function parseEvidence(raw: string | null | undefined): EvidenceReading | null {
  const base = parseImageReading(raw);
  if (!base) return null;
  if (!raw) return { ...base, facts: EMPTY_FACTS, pii: [] };
  const trimmed = raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  try {
    const json = JSON.parse(trimmed) as { facts?: unknown; pii?: unknown };
    return { ...base, facts: parseFacts(json.facts), pii: parsePii(json.pii) };
  } catch {
    return { ...base, facts: EMPTY_FACTS, pii: [] };
  }
}

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Координаты Gemini (0..1000) → прямоугольники в пикселях с запасом:
 * лучше закрасить лишнее, чем оставить половину номера карты.
 */
export function piiRects(boxes: PiiBox[], width: number, height: number, padPx = 6): Rect[] {
  const rects: Rect[] = [];
  for (const { box } of boxes) {
    const [ymin, xmin, ymax, xmax] = box;
    const left = Math.max(0, Math.floor((xmin / 1000) * width) - padPx);
    const top = Math.max(0, Math.floor((ymin / 1000) * height) - padPx);
    const right = Math.min(width, Math.ceil((xmax / 1000) * width) + padPx);
    const bottom = Math.min(height, Math.ceil((ymax / 1000) * height) + padPx);
    const w = right - left;
    const h = bottom - top;
    if (w > 0 && h > 0) rects.push({ left, top, width: w, height: h });
  }
  return rects;
}

/** Факты одной строкой для карточки: «200 000 UZS · 18.12.2026 · Hamkorbank». */
export function factsLine(facts: EvidenceFacts): string {
  const parts: string[] = [];
  if (facts.amount !== null) {
    parts.push(`${facts.amount.toLocaleString("ru-RU").replace(/ /g, " ")}${facts.currency ? ` ${facts.currency}` : ""}`);
  }
  if (facts.date) {
    const [y, m, d] = facts.date.split("-");
    parts.push(`${d}.${m}.${y}`);
  }
  if (facts.company) parts.push(facts.company);
  return parts.join(" · ");
}

/** Чтение скриншота с фактами и координатами ПДн. null — читать нечем или модель упала. */
export async function readEvidence(
  image: Uint8Array,
  mimeType: "image/jpeg" | "image/png" | "image/webp" = "image/jpeg",
): Promise<EvidenceReading | null> {
  const vision = getVision();
  if (!vision) return null;
  const req = {
    image,
    mimeType,
    system: SYSTEM,
    prompt: "Is this a complaint document or something else? Answer with the JSON.",
    json: true,
    // Отказ модели смотреть картинку (safety) — точно не чек и не скриншот.
    blockedText: JSON.stringify({ kind: "OTHER", text: null }),
  };
  const raw = (await vision.readImage(req)) ?? (await vision.readImage(req));
  return parseEvidence(raw);
}
