/**
 * Проверка чтения скриншотов: картинка → текст (VISION_PROVIDER) → жалоба (LLM_PROVIDER).
 *   npm run vision:check -- sms.jpg error.png photo.jpg
 */
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { config } from "dotenv";

config({ path: ".env.local" });

const MIME: Record<string, "image/jpeg" | "image/png" | "image/webp"> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

async function main() {
  const paths = process.argv.slice(2);
  if (!paths.length) throw new Error("Передайте пути к картинкам");

  const { getVision } = await import("../src/server/vision/index");
  const { readComplaintImage } = await import("../src/server/ai/screenshot");
  const { classifyComplaint } = await import("../src/server/ai/classify");
  const { getCatalog } = await import("../src/server/companies/catalog");
  const { getLlm } = await import("../src/server/llm/index");

  console.log(`vision: ${getVision()?.name ?? "нет"}, llm: ${getLlm()?.name ?? "эвристики"}\n`);
  const catalog = await getCatalog();

  for (const path of paths) {
    const mime = MIME[extname(path).toLowerCase()] ?? "image/jpeg";
    const started = Date.now();
    const reading = await readComplaintImage(new Uint8Array(await readFile(path)), mime);
    const visionMs = Date.now() - started;
    console.log(`── ${path} (${visionMs} ms)`);
    if (reading && !reading.relevant) {
      console.log("   не чек и не скриншот → фото НЕ прикладывается\n");
      continue;
    }
    const text = reading?.text;
    if (!text) {
      console.log("   текста нет → фото просто прикладывается\n");
      continue;
    }
    console.log(text.replace(/^/gm, "   │ "));
    const c = await classifyComplaint(text, catalog);
    const topic = catalog.topics.find((t) => t.slug === c.topicSlug);
    console.log(
      `   → компания: ${c.companySlug ?? "?"} (${c.companyConfidence.toFixed(2)}), тема: ${topic?.nameRu ?? c.topicSlug}, ` +
        `сумма: ${c.amountUzs ?? "—"}, дата: ${c.incidentDate ?? "—"}, срочность: ${c.urgency} [${c.source}, ${Date.now() - started} ms]\n`,
    );
  }
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
