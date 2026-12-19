import "server-only";
import { and, count, eq, gt, isNull, sql } from "drizzle-orm";
import type { AudienceFilter } from "@/server/ai/audience";
import { track } from "@/server/analytics";
import { getDb, schema } from "@/server/db";

/**
 * Онбординг кабинета: тур при первом входе и сводка «с прошлого визита».
 * Факт показа тура и время прошлого захода храним у сотрудника, а не в
 * localStorage: человек работает с разных устройств, а тур нужен один раз.
 */

/** Короткий перерыв — не «новый визит»: сводку показываем после паузы. */
export const VISIT_GAP_HOURS = 3;

export interface SinceLastVisit {
  since: Date;
  /** Новых отзывов за время отсутствия. */
  created: number;
  /** Открытых отзывов без единого ответа компании — на сейчас. */
  unanswered: number;
  /** Из них горят: без ответа дольше суток. */
  burning: number;
  /** Всплесков негатива у компании за время отсутствия. */
  alerts: number;
}

/**
 * Отмечает заход и возвращает сводку, если сотрудника не было дольше паузы.
 * Первый заход сводку не показывает: показывать нечего, там тур.
 */
export async function visit(
  memberId: string,
  companyId: string,
  /** Срез по сегменту клиента: сводка считается по тем же отзывам, что и обзор. */
  audience: AudienceFilter = "all",
): Promise<SinceLastVisit | null> {
  const db = getDb();
  const now = new Date();
  const [row] = await db
    .select({ lastVisitAt: schema.businessMembers.lastVisitAt })
    .from(schema.businessMembers)
    .where(eq(schema.businessMembers.id, memberId))
    .limit(1);

  const previous = row?.lastVisitAt ?? null;
  const gapMs = VISIT_GAP_HOURS * 3600 * 1000;
  const isNewVisit = !previous || now.getTime() - previous.getTime() >= gapMs;
  if (isNewVisit) {
    await db
      .update(schema.businessMembers)
      .set({ lastVisitAt: now })
      .where(eq(schema.businessMembers.id, memberId));
  }
  if (!previous || !isNewVisit) return null;

  const c = schema.complaints;
  // Всплески негатива сегмента не знают: инцидент общий для компании.
  const ofAudience = audience === "all" ? undefined : eq(c.audience, audience);
  const [created] = await db
    .select({ n: count() })
    .from(c)
    .where(and(eq(c.companyId, companyId), eq(c.isDemo, false), gt(c.createdAt, previous), ofAudience));

  const [open] = await db
    .select({
      unanswered: count(),
      burning: sql<number>`count(*) filter (where ${c.createdAt} < now() - interval '1 day')`.mapWith(
        Number,
      ),
    })
    .from(c)
    .where(
      and(
        eq(c.companyId, companyId),
        eq(c.isDemo, false),
        isNull(c.firstResponseAt),
        isNull(c.resolvedAt),
        ofAudience,
      ),
    );

  const i = schema.incidents;
  const [alerts] = await db
    .select({ n: count() })
    .from(i)
    .where(and(eq(i.companyId, companyId), gt(i.startedAt, previous)));

  const summary: SinceLastVisit = {
    since: previous,
    created: created?.n ?? 0,
    unanswered: open?.unanswered ?? 0,
    burning: open?.burning ?? 0,
    alerts: alerts?.n ?? 0,
  };
  // Нечего сообщить — не отвлекаем карточкой.
  return summary.created || summary.unanswered || summary.alerts ? summary : null;
}

/** Тур сотруднику ещё не показывали. */
export async function needsTour(memberId: string): Promise<boolean> {
  const [row] = await getDb()
    .select({ seen: schema.businessMembers.tourSeenAt })
    .from(schema.businessMembers)
    .where(eq(schema.businessMembers.id, memberId))
    .limit(1);
  return !row?.seen;
}

/** Тур закончен или пропущен: больше сам не показывается. */
export async function finishTour(
  memberId: string,
  companyId: string,
  outcome: "completed" | "skipped",
  step: number,
): Promise<void> {
  await getDb()
    .update(schema.businessMembers)
    .set({ tourSeenAt: new Date() })
    .where(eq(schema.businessMembers.id, memberId));
  await track({
    name: outcome === "completed" ? "onboarding_completed" : "onboarding_skipped",
    source: "web",
    props: { companyId, step },
  });
}

/** «Показать тур снова» в настройках. */
export async function resetTour(memberId: string): Promise<void> {
  await getDb()
    .update(schema.businessMembers)
    .set({ tourSeenAt: null })
    .where(eq(schema.businessMembers.id, memberId));
}
