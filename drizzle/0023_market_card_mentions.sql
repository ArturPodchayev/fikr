-- Упоминания платёжных систем (Uzcard, Humo, Visa) в отзывах о приложениях
-- банков и сервисов. Одна строка — одна система в одном отзыве: отзыв может
-- упоминать две системы, и в разрезе по системам он должен считаться в обеих.
-- Тексты, как и в market_reviews, показываются только в кабинете.
create table if not exists market_card_mentions (
  id uuid primary key default gen_random_uuid(),
  external_id text not null,
  system text not null,
  app_name text not null,
  company_id uuid references companies(id) on delete set null,
  source text not null,
  theme text not null,
  reviewed_on date not null,
  rating integer,
  lang text,
  sentiment text not null,
  answered boolean not null default false,
  text text,
  url text,
  created_at timestamptz not null default now()
);

create unique index if not exists market_card_mentions_key_idx
  on market_card_mentions (external_id, system);
create index if not exists market_card_mentions_company_idx
  on market_card_mentions (company_id, reviewed_on);
create index if not exists market_card_mentions_system_idx
  on market_card_mentions (system, reviewed_on);
