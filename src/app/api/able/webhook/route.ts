import { ableConfig } from "@/server/identity/able-id";
import { applyAbleWebhook, validateAbleWebhook } from "@/server/identity/able-webhook";

/**
 * Вебхук Able ID: подтверждение/провал биометрической проверки.
 * Able ждёт 2xx за 10 секунд (до 3 повторов) — отвечаем быстро, обработка идемпотентна.
 * Тело запроса не логируем: пишем только attemptId и код ответа (без hash и ПИНФЛ).
 */

/** attemptId из сырого тела — только для лога; ничего больше из тела не берём. */
function attemptIdOf(body: unknown): string | null {
  const data = (body as { data?: { attemptId?: unknown } } | null)?.data;
  return typeof data?.attemptId === "string" ? data.attemptId : null;
}

function log(status: number, attemptId: string | null, note: string): void {
  console.info("[able:webhook]", JSON.stringify({ status, attemptId, note }));
}

export async function POST(req: Request) {
  const config = ableConfig();
  if (!config) {
    log(503, null, "not configured");
    return new Response("able id is not configured", { status: 503 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    log(400, null, "bad json");
    return new Response("bad json", { status: 400 });
  }

  const validated = validateAbleWebhook(body, config);
  if (!validated.ok) {
    log(validated.status, attemptIdOf(body), validated.status === 401 ? "hash mismatch" : "bad shape");
    return new Response(null, { status: validated.status });
  }

  const { status } = await applyAbleWebhook(validated.event);
  log(status, validated.event.attemptId, `passed=${validated.event.passed} code=${validated.event.statusCode}`);
  return Response.json({ ok: status === 200 }, { status });
}
