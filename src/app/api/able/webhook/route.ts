import { ableConfig } from "@/server/identity/able-id";
import { applyAbleWebhook, validateAbleWebhook } from "@/server/identity/able-webhook";

/**
 * Вебхук Able ID: подтверждение/провал биометрической проверки.
 * Able ждёт 2xx за 10 секунд (до 3 повторов) — отвечаем быстро, обработка идемпотентна.
 * Тело запроса не логируем.
 */
export async function POST(req: Request) {
  const config = ableConfig();
  if (!config) return new Response("able id is not configured", { status: 503 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return new Response("bad json", { status: 400 });
  }

  const validated = validateAbleWebhook(body, config);
  if (!validated.ok) return new Response(null, { status: validated.status });

  const { status } = await applyAbleWebhook(validated.event);
  return Response.json({ ok: status === 200 }, { status });
}
