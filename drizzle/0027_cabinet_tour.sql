-- Онбординг кабинета: показан ли тур сотруднику и когда он заходил в прошлый раз.
alter table "business_members" add column if not exists "tour_seen_at" timestamp with time zone;
alter table "business_members" add column if not exists "last_visit_at" timestamp with time zone;
