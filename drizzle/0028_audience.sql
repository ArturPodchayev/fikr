-- Сегмент клиента: физлицо (retail) или юрлицо (business). Ставит классификатор
-- по тексту отзыва, пользователя об этом не спрашиваем. null — отзыв ещё не
-- размечен (до бэкфилла): в срезы кабинета по сегменту он не попадает.
-- Текстом, а не enum — так же, как market_reviews.segment, с которым он
-- сопоставляется один в один (business → business, retail → retail).
alter table complaints add column if not exists audience text;

-- Срезы кабинета всегда идут вместе с компанией и свежестью.
create index if not exists complaints_company_audience_idx
  on complaints (company_id, audience, created_at desc);

-- Блок сотрудника: получает и разбирает только свой сегмент. null — все отзывы.
alter table business_members add column if not exists default_audience text;
