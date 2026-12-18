import "server-only";
import { PostHog } from "posthog-node";
import { POSTHOG_DEFAULT_HOST, serverEnv } from "@/env";
import { getDb, isDbConfigured, schema } from "@/server/db";

export type EventSource = "web" | "bot" | "tma" | "server";

export interface TrackInput {
  /** snake_case, `объект_действие`: user_registered, complaint_created, ... */
  name: string;
  userId?: string;
  /** Анонимный id (PostHog distinct_id, telegram:<id> и т.п.), если пользователя ещё нет. */
  anonId?: string;
  source: EventSource;
  props?: Record<string, unknown>;
}

let posthog: PostHog | null | undefined;

function getPosthog(): PostHog | null {
  if (posthog === undefined) {
    const env = serverEnv();
    posthog = env.POSTHOG_API_KEY
      ? new PostHog(env.POSTHOG_API_KEY, {
          host: env.POSTHOG_HOST ?? POSTHOG_DEFAULT_HOST,
          // Serverless: отправляем сразу, без буфера.
          flushAt: 1,
          flushInterval: 0,
        })
      : null;
  }
  return posthog;
}

/**
 * Пишет событие в нашу БД и в PostHog. Никогда не бросает исключение:
 * сбой аналитики не должен ломать пользовательский сценарий.
 */
export async function track(input: TrackInput): Promise<void> {
  const props = input.props ?? {};
  const distinctId = input.userId ?? input.anonId ?? "anonymous";

  const tasks: Promise<unknown>[] = [];

  if (isDbConfigured()) {
    tasks.push(
      getDb()
        .insert(schema.analyticsEvents)
        .values({
          name: input.name,
          userId: input.userId,
          anonId: input.anonId,
          source: input.source,
          props,
        }),
    );
  }

  const ph = getPosthog();
  if (ph) {
    ph.capture({
      distinctId,
      event: input.name,
      properties: { ...props, source: input.source },
    });
    tasks.push(ph.flush());
  }

  const results = await Promise.allSettled(tasks);
  for (const r of results) {
    if (r.status === "rejected") {
      console.error("[analytics] track failed", input.name, r.reason);
    }
  }
}
