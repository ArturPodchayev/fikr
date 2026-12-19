-- Персональные доступы в кабинет: у каждого сотрудника свой вход.
-- Доступ выдаётся одноразовым приглашением (72 часа), по нему сотрудник заводит
-- вход через Telegram или ссылку на почту. Общий пароль компании остаётся
-- запасным, поэтому email и password_hash перестают быть обязательными.
alter table business_members alter column email drop not null;
alter table business_members alter column password_hash drop not null;
alter table business_members add column if not exists telegram_user_id bigint;
alter table business_members add column if not exists last_login_at timestamptz;
alter table business_members add column if not exists revoked_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'business_members_telegram_user_id_unique'
  ) then
    alter table business_members
      add constraint business_members_telegram_user_id_unique unique (telegram_user_id);
  end if;
end $$;

-- Приглашение одноразовое: гасится при приёме (accepted_at), поэтому по одной
-- ссылке войдёт только один сотрудник. Самого токена в БД нет — только sha256.
create table if not exists cabinet_invites (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  token_hash text not null unique,
  role member_role not null default 'agent',
  created_by uuid references business_members(id) on delete set null,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  member_id uuid references business_members(id) on delete set null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists cabinet_invites_company_idx on cabinet_invites (company_id);

-- Ссылка-вход на почту: одноразовая, 30 минут.
create table if not exists cabinet_login_links (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references business_members(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists cabinet_login_links_member_idx on cabinet_login_links (member_id);

-- Фидбек о кабинете: что полезно, чего не хватает, оценка 1–5.
create table if not exists cabinet_feedback (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  member_id uuid references business_members(id) on delete set null,
  useful text,
  missing text,
  score smallint,
  created_at timestamptz not null default now()
);

create index if not exists cabinet_feedback_company_idx on cabinet_feedback (company_id, created_at);
