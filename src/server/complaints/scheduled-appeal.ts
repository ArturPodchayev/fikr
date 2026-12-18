import "server-only";
import { and, eq, inArray, isNotNull, isNull, lt } from "drizzle-orm";
import { InlineKeyboard } from "grammy";
import { regulatorFor } from "@/server/ai/appeal";
import { track, type EventSource } from "@/server/analytics";
import { encodeCallback } from "@/server/bot/callbacks";
import { botT, isBotLang } from "@/server/bot/i18n";
import { getDb, schema } from "@/server/db";
import { safeSend } from "@/server/notify/telegram";
import { createRegulatorAppeal } from "./appeal";
import { ComplaintError } from "./errors";
import { SILENCE_DAYS_FOR_APPEAL } from "./overdue";

const DAY_MS = 24 * 60 * 60_000;

/** Автор просит: «если компания не ответит за 3 дня — подготовьте обращение». Только автор. */
export async function requestScheduledAppeal(input: {
  complaintId: string;
  userId: string;
  source: EventSource;
}): Promise<{ companyName: string; dueAt: Date }> {
  const db = getDb();
  const [row] = await db
    .select({
      authorId: schema.complaints.authorId,
      createdAt: schema.complaints.createdAt,
      companyName: schema.companies.name,
    })
    .from(schema.complaints)
    .innerJoin(schema.companies, eq(schema.complaints.companyId, schema.companies.id))
    .where(eq(schema.complaints.id, input.complaintId));
  if (!row) throw new ComplaintError("not_found");
  if (row.authorId !== input.userId) throw new ComplaintError("not_author");

  await db
    .update(schema.complaints)
    .set({ appealRequestedAt: new Date() })
    .where(and(eq(schema.complaints.id, input.complaintId), isNull(schema.complaints.appealRequestedAt)));
  await track({
    name: "appeal_scheduled",
    userId: input.userId,
    source: input.source,
    props: { complaint_id: input.complaintId },
  });
  return { companyName: row.companyName, dueAt: new Date(row.createdAt.getTime() + SILENCE_DAYS_FOR_APPEAL * DAY_MS) };
}

/**
 * Доставляет обращения, которые авторы заказали заранее: компания молчит
 * 3 дня → генерируем текст и шлём автору в Telegram. Без cron: вызывается
 * после входящих апдейтов бота (не чаще раза в 5 минут на инстанс).
 */
export async function deliverScheduledAppeals(limit = 5): Promise<number> {
  const db = getDb();
  const cutoff = new Date(Date.now() - SILENCE_DAYS_FOR_APPEAL * DAY_MS);
  const due = await db
    .select({ id: schema.complaints.id })
    .from(schema.complaints)
    .where(
      and(
        isNotNull(schema.complaints.appealRequestedAt),
        isNull(schema.complaints.appealOfferedAt),
        isNull(schema.complaints.firstResponseAt),
        isNull(schema.complaints.hiddenAt),
        inArray(schema.complaints.status, ["new", "in_progress"]),
        lt(schema.complaints.createdAt, cutoff),
      ),
    )
    .limit(limit);

  let delivered = 0;
  for (const { id } of due) {
    // Захват: параллельный инстанс не отправит то же обращение второй раз.
    const [claimed] = await db
      .update(schema.complaints)
      .set({ appealOfferedAt: new Date() })
      .where(and(eq(schema.complaints.id, id), isNull(schema.complaints.appealOfferedAt)))
      .returning({ authorId: schema.complaints.authorId, number: schema.complaints.number, companyId: schema.complaints.companyId });
    if (!claimed) continue;

    const [author] = await db
      .select({ telegramId: schema.users.telegramId, lang: schema.users.lang })
      .from(schema.users)
      .where(eq(schema.users.id, claimed.authorId));
    const [company] = await db
      .select({ name: schema.companies.name, category: schema.categories.slug })
      .from(schema.companies)
      .innerJoin(schema.categories, eq(schema.companies.categoryId, schema.categories.id))
      .where(eq(schema.companies.id, claimed.companyId));
    if (!author?.telegramId || !company) continue;

    const lang = isBotLang(author.lang) ? author.lang : "uz";
    const t = botT(lang);
    try {
      const appeal = await createRegulatorAppeal({ complaintId: id, userId: claimed.authorId, lang, source: "server" });
      const regulator = t(`appeal.regulator.${regulatorFor(company.category)}`);
      await safeSend(author.telegramId, t("appeal.autoReady", { company: company.name, number: claimed.number, regulator }));
      await safeSend(
        author.telegramId,
        appeal.text,
        new InlineKeyboard().text(t("btn.appealSent"), encodeCallback({ kind: "appealSent", appealId: appeal.appealId })),
      );
      delivered++;
    } catch (error) {
      console.error("[appeal] scheduled delivery failed", id, error);
      // Вернём в очередь: попробуем при следующем проходе.
      await db.update(schema.complaints).set({ appealOfferedAt: null }).where(eq(schema.complaints.id, id));
    }
  }
  return delivered;
}

let lastRun = 0;
const RUN_INTERVAL_MS = 5 * 60_000;

/** Троттлинг для вызова на каждом апдейте бота. */
export async function maybeDeliverScheduledAppeals(): Promise<void> {
  if (Date.now() - lastRun < RUN_INTERVAL_MS) return;
  lastRun = Date.now();
  try {
    const n = await deliverScheduledAppeals();
    if (n) console.info(`[appeal] delivered ${n} scheduled appeals`);
  } catch (error) {
    console.error("[appeal] scheduled sweep failed", error);
  }
}
