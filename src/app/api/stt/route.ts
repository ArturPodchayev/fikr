import { connection } from "next/server";
import { track } from "@/server/analytics";
import { getCatalog } from "@/server/companies/catalog";
import { getSpeechToText } from "@/server/stt";
import { sttKeyterms } from "@/server/stt/keyterms";
import { KOTIB_MAX_BYTES, KOTIB_MAX_SECONDS } from "@/server/stt/kotib";
import { recentWebStt, sttLimitHit } from "@/server/stt/web-limits";
import { currentWebUser } from "@/server/users/web-user";

/**
 * Голосовой ввод в форме на сайте и в Mini App: multipart с аудио → текст.
 * Тот же распознаватель, что у бота (Kotib AI), те же подсказки из справочника
 * компаний. Аудио не храним: байты живут только в памяти этого запроса.
 */
export const maxDuration = 60;

export async function POST(request: Request) {
  await connection();

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "bad_request" }, { status: 400 });
  }

  // Вход — cookie сайта или initData Mini App; номер должен быть подтверждён.
  const initData = form.get("initData");
  const user = await currentWebUser(typeof initData === "string" ? initData : null);
  if (!user?.verifiedAt) return Response.json({ error: "unauthorized" }, { status: 401 });

  const stt = getSpeechToText();
  if (!stt) return Response.json({ error: "unavailable" }, { status: 503 });

  const file = form.get("audio");
  if (!(file instanceof Blob) || file.size === 0) {
    return Response.json({ error: "bad_request" }, { status: 400 });
  }
  const seconds = Number(form.get("seconds") ?? 0);
  if (file.size > KOTIB_MAX_BYTES || seconds > KOTIB_MAX_SECONDS) {
    return Response.json({ error: "too_large" }, { status: 413 });
  }

  if (sttLimitHit(await recentWebStt(user.id))) {
    return Response.json({ error: "rate_limited" }, { status: 429 });
  }

  // Язык передаём только когда человек выбрал его сам (русская версия сайта);
  // на узбекской версии (локаль по умолчанию) язык определяет провайдер.
  const langField = form.get("lang");
  const languageHint = langField === "ru" || langField === "uz" ? langField : undefined;

  try {
    const transcript = await stt.transcribe({
      audio: new Uint8Array(await file.arrayBuffer()),
      contentType: file.type || "audio/wav",
      languageHint,
      keyterms: sttKeyterms((await getCatalog()).companies),
    });
    await track({
      name: "web_voice_transcribed",
      userId: user.id,
      source: "web",
      props: { provider: transcript.provider, duration_s: Math.round(seconds), chars: transcript.text.length },
    });
    return Response.json({ text: transcript.text });
  } catch (error) {
    console.warn(`[stt:web] failed: ${String(error)}`);
    await track({ name: "web_voice_failed", userId: user.id, source: "web", props: { duration_s: Math.round(seconds) } });
    return Response.json({ error: "failed" }, { status: 502 });
  }
}
