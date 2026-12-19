-- Язык попытки Able ID: страницы возврата (/able/done, /able/error) показывают
-- текст на том языке, на котором человек проходил проверку.
ALTER TABLE "able_attempts" ADD COLUMN IF NOT EXISTS "lang" text DEFAULT 'uz' NOT NULL;
