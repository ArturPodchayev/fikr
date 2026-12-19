import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { cache } from "react";
import { parseOffer, type OfferAudience, type OfferDocument, type OfferLang } from "./document";

export * from "./document";

/**
 * Чтение утверждённого текста оферты с диска. Файлы лежат в content/offer
 * рядом с исходными PDF и попадают в сборку как обычные ресурсы репозитория.
 */
export const loadOffer = cache(
  async (audience: OfferAudience, lang: OfferLang): Promise<OfferDocument> => {
    const file = path.join(process.cwd(), "content", "offer", `${audience}.${lang}.md`);
    return parseOffer(await readFile(file, "utf8"));
  },
);
