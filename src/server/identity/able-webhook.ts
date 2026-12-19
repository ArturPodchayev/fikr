import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { track } from "@/server/analytics";
import { getDb, schema } from "@/server/db";
import { InlineKeyboard } from "grammy";
import { botT, type BotLang } from "@/server/bot/i18n";
import { appUrl } from "@/lib/urls";
import { safeSend } from "@/server/notify/telegram";
import { refreshTrustLevel } from "./index";
import { ABLE_DUPLICATE_CODE, ableConfig, verifyAbleHash, type AbleConfig } from "./able-id";

/**
 * Обработка вебхука Able ID. Able шлёт POST на каждый URL из hooks и ждёт 2xx за 10 с
 * (до 3 повторов) — поэтому отвечаем быстро и идемпотентно.
 */

const webhookSchema = z.object({
  statusCode: z.number(),
  type: z.string(),
  data: z.object({
    attemptId: z.string().min(1),
    transactionId: z.string().min(1),
    hash: z.string().min(1),
    redirect: z.string().optional(),
  }),
});

export interface AbleWebhookEvent {
  passed: boolean;
  statusCode: number;
  attemptId: string;
  transactionId: string;
}

export type AbleWebhookValidation =
  | { ok: true; event: AbleWebhookEvent }
  | { ok: false; status: 400 | 401 };

/** Чистая часть: zod-парсинг тела и проверка hash (timingSafeEqual внутри). */
export function validateAbleWebhook(body: unknown, config: AbleConfig): AbleWebhookValidation {
  const parsed = webhookSchema.safeParse(body);
  if (!parsed.success) return { ok: false, status: 400 };
  const { statusCode, type, data } = parsed.data;
  if (!verifyAbleHash(config.projectId, config.secret, data.attemptId, data.hash)) {
    return { ok: false, status: 401 };
  }
  return {
    ok: true,
    event: {
      passed: statusCode === 200 && type === "SUCCESS",
      statusCode,
      attemptId: data.attemptId,
      transactionId: data.transactionId,
    },
  };
}

export type AbleOutcome = "ignore" | "pass" | "duplicate" | "fail";

/**
 * Чистое решение по попытке:
 * повтор вебхука (не pending) — ignore; чужой subject — duplicate; иначе pass/fail.
 */
export function decideAbleOutcome(
  attempt: { status: "pending" | "passed" | "failed"; userId: string; attemptId: string | null },
  event: AbleWebhookEvent,
  existingSubjectUserId: string | null,
): AbleOutcome {
  if (attempt.status !== "pending") return "ignore";
  if (attempt.attemptId && attempt.attemptId !== event.attemptId) return "ignore";
  if (!event.passed) return "fail";
  if (existingSubjectUserId && existingSubjectUserId !== attempt.userId) return "duplicate";
  return "pass";
}

/** Применяет событие вебхука: статус попытки, верификация, уровень доверия, событие, бот. */
export async function applyAbleWebhook(event: AbleWebhookEvent): Promise<{ status: 200 | 404 }> {
  const db = getDb();
  const [attempt] = await db
    .select()
    .from(schema.ableAttempts)
    .where(eq(schema.ableAttempts.transactionId, event.transactionId))
    .limit(1);
  if (!attempt) return { status: 404 };

  // Чей это паспорт: один subject — один аккаунт, перепривязку не делаем.
  const [existing] = await db
    .select({ userId: schema.identityVerifications.userId })
    .from(schema.identityVerifications)
    .where(eq(schema.identityVerifications.subject, attempt.subjectHash))
    .limit(1);

  const outcome = decideAbleOutcome(attempt, event, existing?.userId ?? null);
  if (outcome === "ignore") return { status: 200 };

  const now = new Date();
  if (outcome === "pass") {
    await db.transaction(async (tx) => {
      await tx
        .insert(schema.identityVerifications)
        .values({
          userId: attempt.userId,
          provider: "able_id",
          subject: attempt.subjectHash,
          payload: { attemptId: event.attemptId, env: ableConfig()?.env ?? "dev" },
          verifiedAt: now,
        })
        // Тот же пользователь прошёл повторно — обновится verified_at; чужой subject сюда не попадает.
        .onConflictDoUpdate({
          target: [schema.identityVerifications.provider, schema.identityVerifications.subject],
          set: { verifiedAt: now },
        });
      await tx
        .update(schema.ableAttempts)
        .set({ status: "passed", attemptId: attempt.attemptId ?? event.attemptId, finishedAt: now })
        .where(eq(schema.ableAttempts.id, attempt.id));
      await tx.update(schema.users).set({ verifiedAt: now }).where(eq(schema.users.id, attempt.userId));
      await refreshTrustLevel(tx, attempt.userId);
    });
    await track({
      name: "able_id_verified",
      userId: attempt.userId,
      source: attempt.channel,
      props: { channel: attempt.channel },
    });
    await notifyUser(attempt.userId);
    return { status: 200 };
  }

  const errorCode = outcome === "duplicate" ? ABLE_DUPLICATE_CODE : event.statusCode;
  await db
    .update(schema.ableAttempts)
    .set({ status: "failed", errorCode, finishedAt: now })
    .where(eq(schema.ableAttempts.id, attempt.id));
  await track({
    name: "able_id_failed",
    userId: attempt.userId,
    source: attempt.channel,
    props: { channel: attempt.channel, error_code: errorCode },
  });
  // «Один человек — один голос»: человеку важно понять, почему не засчитали.
  // Чей именно это аккаунт, не раскрываем.
  if (outcome === "duplicate") await notifyUser(attempt.userId, "able.duplicate");
  return { status: 200 };
}

/** Итог проверки в Telegram, если у пользователя есть telegram_id. */
async function notifyUser(userId: string, key: "able.verified" | "able.duplicate" = "able.verified"): Promise<void> {
  const [user] = await getDb()
    .select({ telegramId: schema.users.telegramId, lang: schema.users.lang })
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .limit(1);
  if (!user?.telegramId) return;
  const lang: BotLang = user.lang === "ru" ? "ru" : "uz";
  const t = botT(lang);
  // Mini App Telegram принимает только по https: локально кнопки не будет, текст придёт.
  const keyboard = appUrl().startsWith("https://")
    ? new InlineKeyboard().webApp(t("btn.openProfile"), `${appUrl()}/tma`)
    : undefined;
  await safeSend(user.telegramId, t(key), keyboard);
}
