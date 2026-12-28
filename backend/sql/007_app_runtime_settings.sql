-- Runtime AI settings stored safely for admin panel configuration.
-- Service-role access only: RLS is enabled with no public policies.

create table if not exists public.app_runtime_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

alter table public.app_runtime_settings enable row level security;
revoke all on table public.app_runtime_settings from anon, authenticated;
grant select, insert, update, delete on table public.app_runtime_settings to service_role;
