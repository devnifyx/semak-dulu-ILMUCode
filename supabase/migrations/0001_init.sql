-- SemakDulu initial schema (docs/DATABASE.md §1.3). No message content is ever stored.
-- Apply once in the Supabase SQL editor. Never edit after applying; add 0002_… instead.

create table checks (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  device_hash  text,
  source       text not null check (source in ('paste', 'screenshot', 'share')),
  lang         text not null check (lang in ('ms', 'en')),
  verdict      text not null check (verdict in ('bahaya', 'berhati_hati', 'tiada_tanda')),
  score        int  not null check (score between 0 and 100),
  rule_ids     text[] not null default '{}',
  domains      text[] not null default '{}',
  ai_used      boolean not null,
  latency_ms   int check (latency_ms >= 0)
);

create table feedback (
  id             uuid primary key default gen_random_uuid(),
  check_id       uuid not null unique references checks(id) on delete cascade,
  created_at     timestamptz not null default now(),
  helpful        boolean,
  actually_scam  boolean
);

create index checks_created_at_idx on checks (created_at);

alter table checks   enable row level security;
alter table feedback enable row level security;
-- No policies: only the server (service role key) can read or write.
