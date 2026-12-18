/**
 * Сравнение распознавателей на реальном голосовом (проверка узбекского).
 *   npm run stt:check -- ./samples/uz.ogg uz
 * Каждый провайдер цепочки вызывается отдельно: видно текст, уверенность и время.
 */
import { readFile } from "node:fs/promises";
import { config } from "dotenv";

config({ path: ".env.local" });

async function main() {
  const [file, lang = "uz"] = process.argv.slice(2);
  if (!file) throw new Error("Укажите путь к .ogg/.mp3/.wav");
  const key = process.env.SPEKO_API_KEY;
  if (!key) throw new Error("SPEKO_API_KEY не задан в .env.local");

  const { buildSttChain } = await import("../src/server/stt/index");
  const audio = new Uint8Array(await readFile(file));
  const contentType = file.endsWith(".mp3")
    ? "audio/mpeg"
    : file.endsWith(".wav")
      ? "audio/wav"
      : "audio/ogg";

  for (const stt of buildSttChain(key)) {
    const started = Date.now();
    try {
      const r = await stt.transcribe({
        audio,
        contentType,
        languageHint: lang === "ru" ? "ru" : "uz",
      });
      console.log(
        `\n✔ ${stt.name} (${Date.now() - started} ms) provider=${r.provider} model=${r.model ?? "?"} confidence=${r.confidence}\n  ${r.text}`,
      );
    } catch (error) {
      console.log(`\n✘ ${stt.name} (${Date.now() - started} ms)\n  ${String(error)}`);
    }
  }
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
