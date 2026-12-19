-- Ответ компании прямо из Telegram: уведомления о новых отзывах приходят
-- сотруднику по умолчанию, настраивать в кабинете ничего не нужно.
-- «/notify off» в боте ставит notify_off = true только этому сотруднику.
alter table business_members add column if not exists notify_off boolean not null default false;
