-- Tokopedia admin-only state; all access is mediated by the tokopedia-admin Edge Function.
create extension if not exists pgcrypto;

create table if not exists public.tokopedia_admin_config (
  id smallint primary key default 1 check (id = 1),
  pin_salt text not null,
  pin_hash text not null,
  failed_attempts integer not null default 0 check (failed_attempts >= 0),
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.tokopedia_admin_sessions (
  token_hash text primary key,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);

alter table public.tokopedia_admin_config enable row level security;
alter table public.tokopedia_admin_sessions enable row level security;
revoke all on public.tokopedia_admin_config from anon, authenticated;
revoke all on public.tokopedia_admin_sessions from anon, authenticated;

insert into public.tokopedia_admin_config (id, pin_salt, pin_hash)
values (1, '5fb123d92fc72b8271bf9d8518d5f278', '962afc98d7a36055479fd1db478a4c261475691a0e72083e6a43d992f0283afe')
on conflict (id) do nothing;
