-- Отзывы о банках из публичных сторов и карт: внешний срез рынка для кабинета.
-- В ленту, рейтинг и статистику fikrhaq не попадают: это чужие площадки.
-- Тексты отзывов не храним — только агрегируемые поля.
CREATE TABLE IF NOT EXISTS "market_reviews" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "external_id" text NOT NULL,
  "source" text NOT NULL,
  "bank_name" text NOT NULL,
  "company_id" uuid REFERENCES "companies"("id") ON DELETE SET NULL,
  "product" text,
  "reviewed_on" date NOT NULL,
  "rating" integer,
  "lang" text,
  "sentiment" text NOT NULL,
  "category" text NOT NULL,
  "category_extra" text,
  "answered" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "market_reviews_external_idx" ON "market_reviews" ("external_id");
CREATE INDEX IF NOT EXISTS "market_reviews_company_idx" ON "market_reviews" ("company_id", "reviewed_on");
CREATE INDEX IF NOT EXISTS "market_reviews_bank_idx" ON "market_reviews" ("bank_name");
