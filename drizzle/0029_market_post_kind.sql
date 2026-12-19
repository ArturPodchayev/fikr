-- Тип поста для выгрузок соцсетей: в магазинах отзыв всегда отзыв с оценкой,
-- в соцсети это жалоба, вопрос или мнение. У магазинных строк остаётся NULL.
ALTER TABLE "market_reviews" ADD COLUMN IF NOT EXISTS "post_kind" text;--> statement-breakpoint
ALTER TABLE "market_card_mentions" ADD COLUMN IF NOT EXISTS "post_kind" text;
