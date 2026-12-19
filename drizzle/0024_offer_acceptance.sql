-- Акцепт публичной оферты: кто, когда и какую редакцию принял.
-- Версия хранится строкой (OFFER_VERSION, например 2026-12-20): при выпуске
-- новой редакции сохранённая версия перестаёт совпадать с текущей, и согласие
-- запрашивается заново — у пользователя при следующем отзыве, у сотрудника
-- компании при входе в кабинет.
alter table users add column if not exists offer_version text;
alter table users add column if not exists offer_accepted_at timestamptz;

alter table business_members add column if not exists offer_version text;
alter table business_members add column if not exists offer_accepted_at timestamptz;
