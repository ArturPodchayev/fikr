-- Текст отзыва и ссылка на него в сторе: нужны блоку «Голос клиента» в кабинете.
-- Показываем только в кабинете компании и только с маской ПДн; на публичных
-- страницах fikrhaq чужие тексты не показываем никогда.
ALTER TABLE "market_reviews" ADD COLUMN IF NOT EXISTS "text" text;
ALTER TABLE "market_reviews" ADD COLUMN IF NOT EXISTS "url" text;
