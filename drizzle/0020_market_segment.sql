-- Сегмент отзыва: business (бизнес-приложения банков) или retail (физлица).
-- Сравнение в кабинете строится только внутри сегмента.
ALTER TABLE "market_reviews" ADD COLUMN IF NOT EXISTS "segment" text DEFAULT 'business' NOT NULL;

CREATE INDEX IF NOT EXISTS "market_reviews_segment_idx" ON "market_reviews" ("segment", "reviewed_on");

-- Ключ строки стал «сегмент:номер»; переносим уже загруженную бизнес-выгрузку,
-- чтобы повторный импорт обновлял её, а не задваивал.
UPDATE "market_reviews"
   SET "external_id" = 'business:' || split_part("external_id", ':', 2)
 WHERE "external_id" LIKE 'Все отзывы:%';
