-- Перенос отзывов из открытых источников (Facebook-группа потребителей):
-- автора у нас нет, поэтому источник и ссылка хранятся на самой жалобе.
-- Ссылка уникальна — повторный импорт того же поста ничего не создаёт.
ALTER TABLE "complaints" ADD COLUMN IF NOT EXISTS "source_name" text;--> statement-breakpoint
ALTER TABLE "complaints" ADD COLUMN IF NOT EXISTS "source_url" text;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "complaints_source_url_idx" ON "complaints" USING btree ("source_url");
