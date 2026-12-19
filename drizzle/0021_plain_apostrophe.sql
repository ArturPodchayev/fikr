-- Одно написание апострофа везде: обычный '. Варианты ‘ ’ ʻ ʼ приехали
-- из открытых данных и ломали вид названия («Ipak Yo‘li Bank»).
-- Поиск и алиасы и так нормализуют все варианты (normalize в companies/match).

-- Сначала убираем алиасы, которые после замены стали бы дублями.
DELETE FROM "company_aliases" a
 USING "company_aliases" b
 WHERE a.company_id = b.company_id
   AND a.id > b.id
   AND translate(a.alias, U&'\2018\2019\02BB\02BC', '''''''''') = translate(b.alias, U&'\2018\2019\02BB\02BC', '''''''''');

UPDATE "company_aliases"
   SET "alias" = translate("alias", U&'\2018\2019\02BB\02BC', '''''''''')
 WHERE "alias" <> translate("alias", U&'\2018\2019\02BB\02BC', '''''''''');

UPDATE "companies"
   SET "name" = translate("name", U&'\2018\2019\02BB\02BC', ''''''''''),
       "legal_name" = translate("legal_name", U&'\2018\2019\02BB\02BC', ''''''''''),
       "description_uz" = translate("description_uz", U&'\2018\2019\02BB\02BC', ''''''''''),
       "description_ru" = translate("description_ru", U&'\2018\2019\02BB\02BC', '''''''''')
 WHERE "name" ~ U&'[\2018\2019\02BB\02BC]'
    OR "legal_name" ~ U&'[\2018\2019\02BB\02BC]'
    OR "description_uz" ~ U&'[\2018\2019\02BB\02BC]'
    OR "description_ru" ~ U&'[\2018\2019\02BB\02BC]';
