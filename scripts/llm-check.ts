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
  const { decideKind } = await import("@/server/ai/complaint-kind");
  const { checkReply } = await import("@/server/ai/reply-check");

  const text =
    process.argv[2] ??
    "Тибиси банк списал с карты 1,5 млн сум за подписку, которую я не оформлял. Поддержка третий день молчит, пойду в ЦБ.";
  console.log("provider:", getLlm()?.name ?? "none (heuristics)");

  let t = Date.now();
  const c = await classifyComplaint(text, await getCatalog());
  console.log(`classify ${Date.now() - t} ms`, c, "kind:", decideKind(c.features));

  for (const replyText of [
    "Здравствуйте! Приносим извинения за неудобства. Ваше обращение передано в профильное подразделение.",
    "Проверили операцию: списание 1,5 млн за подписку ошибочное. Вернём деньги на карту в течение 3 рабочих дней, подписку отключили.",
    "Пришлите, пожалуйста, последние 4 цифры карты и дату списания — без них не найдём операцию.",
  ]) {
    t = Date.now();
    const r = await checkReply({ complaintText: text, replyText, lang: "ru" });
    console.log(`reply-check ${Date.now() - t} ms`, r?.verdict, r);
  }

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
