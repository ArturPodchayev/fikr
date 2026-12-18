/**
 * Проверка LLM-провайдера: классификация + обращение на тестовой жалобе.
 *   npm run llm:check -- "текст жалобы"
 * Провайдер — из LLM_PROVIDER (.env.local). В БД ничего не пишет.
 */
import { config } from "dotenv";
config({ path: ".env.local" });

async function main() {
  const { getLlm } = await import("@/server/llm");
  const { getCatalog } = await import("@/server/companies/catalog");
  const { classifyComplaint } = await import("@/server/ai/classify");
  const { generateRegulatorAppeal } = await import("@/server/ai/appeal");

  const text =
    process.argv[2] ??
    "Тибиси банк списал с карты 1,5 млн сум за подписку, которую я не оформлял. Поддержка третий день молчит, пойду в ЦБ.";
  console.log("provider:", getLlm()?.name ?? "none (heuristics)");

  let t = Date.now();
  const c = await classifyComplaint(text, await getCatalog());
  console.log(`classify ${Date.now() - t} ms`, c);

  t = Date.now();
  const appeal = await generateRegulatorAppeal({
    lang: "ru",
    regulatorName: "Центральный банк Республики Узбекистан",
    companyName: "TBC Bank",
    complaintNumber: 1,
    complaintUrl: "https://example.com/c/1",
    body: text,
    createdAt: new Date(Date.now() - 3 * 86_400_000),
    daysSilent: 3,
    amountUzs: c.amountUzs,
  });
  console.log(`appeal ${Date.now() - t} ms, source=${appeal.source}\n${appeal.text}`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
